package com.bone.procurement.contract.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.core.model.PageResult;
import com.bone.procurement.contract.application.command.CreateContractCommand;
import com.bone.procurement.contract.domain.ContractErrors;
import com.bone.procurement.contract.domain.model.execution.ContractPriceItem;
import com.bone.procurement.contract.domain.model.execution.ContractStatus;
import com.bone.procurement.contract.domain.model.execution.ContractType;
import com.bone.procurement.contract.domain.model.execution.ProcurementContract;
import com.bone.procurement.contract.domain.repository.ContractPriceItemRepository;
import com.bone.procurement.contract.domain.repository.ProcurementContractRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.Year;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 合同履行应用服务：合同生命周期 + 价格清单报价 + 额度占用/释放。
 *
 * <p>与 AI 合同审查（ContractReview）是同一上下文内的两个职责：审查回答「条款是否可签」， 履行回答「签了之后价格从哪来、额度还能不能用」。两者通过 contractNo
 * 关联，互不覆盖。
 */
@Service
@NoDomainEvent
public class ContractApplicationService {

  private static final int MAX_RETRY = 3;

  private final ProcurementContractRepository contractRepository;
  private final ContractPriceItemRepository priceItemRepository;

  public ContractApplicationService(
      ProcurementContractRepository contractRepository,
      ContractPriceItemRepository priceItemRepository) {
    this.contractRepository = contractRepository;
    this.priceItemRepository = priceItemRepository;
  }

  @Transactional
  public ProcurementContract create(CreateContractCommand cmd) {
    ContractType type;
    try {
      type = ContractType.valueOf(cmd.contractType());
    } catch (IllegalArgumentException e) {
      throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "未知合同类型：" + cmd.contractType());
    }
    if (cmd.totalAmount().signum() <= 0) {
      throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "合同总额必须大于 0");
    }
    Date validFrom = parseDate(cmd.validFrom());
    Date validTo = parseDate(cmd.validTo());
    if (validFrom != null && validTo != null && validFrom.after(validTo)) {
      throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "合同有效期起止颠倒");
    }

    ProcurementContract contract =
        ProcurementContract.create(
            cmd.tenantId(),
            nextContractNo(cmd.tenantId()),
            type,
            cmd.vendorPartyId(),
            cmd.legalEntityId(),
            cmd.orgId(),
            cmd.currency(),
            cmd.totalAmount(),
            validFrom,
            validTo,
            cmd.sourceNo());
    Long contractId = contractRepository.save(contract);
    contract.setId(contractId);

    List<ContractPriceItem> items = new ArrayList<>();
    for (CreateContractCommand.PriceItem p : cmd.priceItems()) {
      ContractPriceItem item = new ContractPriceItem();
      item.setTenantId(cmd.tenantId());
      item.setContractId(contractId);
      item.setItemId(p.itemId());
      item.setItemName(p.itemName());
      item.setUnit(p.unit());
      item.setUnitPrice(p.unitPrice().setScale(4, RoundingMode.HALF_UP));
      item.setTaxRate(p.taxRate());
      item.setCurrency(cmd.currency());
      item.setValidFrom(parseDate(p.validFrom()));
      item.setValidTo(parseDate(p.validTo()));
      item.setMinQty(p.minQty());
      item.setVersion(0);
      item.setCreatedAt(new Date());
      item.setUpdatedAt(new Date());
      priceItemRepository.save(item);
      items.add(item);
    }
    return contract;
  }

  @Transactional
  public ProcurementContract activate(Long tenantId, String contractNo) {
    ProcurementContract c = load(tenantId, contractNo);
    c.activate();
    c.setUpdatedAt(new Date());
    contractRepository.save(c);
    return c;
  }

  @Transactional
  public ProcurementContract close(Long tenantId, String contractNo) {
    ProcurementContract c = load(tenantId, contractNo);
    c.close();
    c.setUpdatedAt(new Date());
    contractRepository.save(c);
    return c;
  }

  @Transactional(readOnly = true)
  public PageResult<ProcurementContract> list(Long tenantId, String status, int page, int size) {
    int safePage = Math.max(page, 1);
    int safeSize = Math.min(Math.max(size, 1), 200);
    return contractRepository.findPage(tenantId, status, safePage, safeSize);
  }

  public Optional<ProcurementContract> findByNo(Long tenantId, String contractNo) {
    return contractRepository.findByNo(tenantId, contractNo);
  }

  public List<ContractPriceItem> priceItems(Long tenantId, String contractNo) {
    ProcurementContract c = load(tenantId, contractNo);
    return priceItemRepository.findByContractId(tenantId, c.getId());
  }

  /**
   * 追加合同价格（再次报价 / 价格版本）：只新增条目，不覆盖历史，保留可追溯的调价轨迹。
   *
   * <p>有效期未到的条目不会命中报价；同一物料同一时点命中「生效时间最晚」的版本。
   */
  @Transactional
  public ContractPriceItem addPriceItem(
      Long tenantId, String contractNo, CreateContractCommand.PriceItem p) {
    ProcurementContract c = load(tenantId, contractNo);
    if (c.status() == ContractStatus.CLOSED) {
      throw ContractErrors.of(ContractErrors.CONTRACT_NOT_ACTIVE, "合同已关闭，禁止新增价格：" + contractNo);
    }
    if (p.unitPrice() == null || p.unitPrice().signum() <= 0) {
      throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "合同单价必须大于 0");
    }
    if (p.taxRate() == null
        || p.taxRate().signum() < 0
        || p.taxRate().compareTo(BigDecimal.ONE) > 0) {
      throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "税率必须在 [0,1] 区间");
    }
    Date from = parseDate(p.validFrom());
    Date to = parseDate(p.validTo());
    if (from != null && to != null && from.after(to)) {
      throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "价格有效期起止颠倒");
    }

    ContractPriceItem item = new ContractPriceItem();
    item.setTenantId(tenantId);
    item.setContractId(c.getId());
    item.setItemId(p.itemId());
    item.setItemName(p.itemName());
    item.setUnit(p.unit());
    item.setUnitPrice(p.unitPrice().setScale(4, RoundingMode.HALF_UP));
    item.setTaxRate(p.taxRate());
    item.setCurrency(c.getCurrency());
    item.setValidFrom(from);
    item.setValidTo(to);
    item.setMinQty(p.minQty());
    item.setVersion(0);
    Date now = new Date();
    item.setCreatedAt(now);
    item.setUpdatedAt(now);
    priceItemRepository.save(item);
    return item;
  }

  private static Date effectiveStart(ContractPriceItem item) {
    return item.getValidFrom() == null ? new Date(0L) : item.getValidFrom();
  }

  /** 报价：仅生效合同、有效期内、清单内商品可报价；minQty 不满足 fail-closed。 */
  @Transactional(readOnly = true)
  public PriceQuote quote(
      Long tenantId, String contractNo, String itemId, BigDecimal quantity, Date at) {
    ProcurementContract c = load(tenantId, contractNo);
    if (c.status() != ContractStatus.ACTIVE) {
      throw ContractErrors.of(
          ContractErrors.CONTRACT_NOT_ACTIVE, contractNo + " 当前状态=" + c.status());
    }
    Date when = at == null ? new Date() : at;
    if ((c.getValidFrom() != null && when.before(c.getValidFrom()))
        || (c.getValidTo() != null && when.after(c.getValidTo()))) {
      throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "合同不在有效期内：" + contractNo);
    }
    List<ContractPriceItem> candidates =
        priceItemRepository.findByContractIdAndItemId(tenantId, c.getId(), itemId);
    // 同一物料可能存在多次报价（价格版本）：取「已生效且生效时间最晚」的一条，
    // 而不是依赖数据库返回顺序，避免再次报价后被旧价命中。
    ContractPriceItem hit = null;
    for (ContractPriceItem item : candidates) {
      if (item.getValidFrom() != null && when.before(item.getValidFrom())) continue;
      if (item.getValidTo() != null && when.after(item.getValidTo())) continue;
      if (hit == null || effectiveStart(item).after(effectiveStart(hit))) {
        hit = item;
      }
    }
    if (hit == null) {
      throw ContractErrors.of(
          ContractErrors.CONTRACT_ITEM_NOT_FOUND, "合同价格清单无有效价格：" + contractNo + "/" + itemId);
    }
    if (hit.getMinQty() != null && quantity != null && quantity.compareTo(hit.getMinQty()) < 0) {
      throw ContractErrors.of(
          ContractErrors.CONTRACT_ITEM_INVALID, "数量 " + quantity + " 低于合同最小起订量 " + hit.getMinQty());
    }
    return new PriceQuote(
        c.getContractNo(),
        c.getVendorPartyId(),
        c.getLegalEntityId(),
        hit.getCurrency() == null ? c.getCurrency() : hit.getCurrency(),
        hit.getUnitPrice(),
        hit.getTaxRate());
  }

  /** 占用合同额度（PO 建单时调用；同库本地事务，失败随 PO 建单一起回滚）。 */
  @Transactional
  public ProcurementContract reserve(Long tenantId, String contractNo, BigDecimal amount) {
    ProcurementContract c = load(tenantId, contractNo);
    try {
      c.reserve(amount);
    } catch (IllegalStateException e) {
      throw ContractErrors.of(ContractErrors.CONTRACT_SCOPE_EXCEEDED, e.getMessage());
    }
    c.setUpdatedAt(new Date());
    contractRepository.save(c);
    return c;
  }

  /** 释放合同额度（订单取消/退回时调用）。 */
  @Transactional
  public ProcurementContract release(Long tenantId, String contractNo, BigDecimal amount) {
    ProcurementContract c = load(tenantId, contractNo);
    c.release(amount);
    c.setUpdatedAt(new Date());
    contractRepository.save(c);
    return c;
  }

  private ProcurementContract load(Long tenantId, String contractNo) {
    return contractRepository
        .findByNo(tenantId, contractNo)
        .orElseThrow(() -> ContractErrors.of(ContractErrors.CONTRACT_NOT_FOUND, contractNo));
  }

  private String nextContractNo(Long tenantId) {
    int year = Year.now().getValue();
    for (int seq = 1; seq <= MAX_RETRY; seq++) {
      String no = "CT-" + year + "-" + String.format("%06d", seq);
      if (!contractRepository.hasNo(tenantId, no)) {
        return no;
      }
    }
    // 高并发建合同时退化为时间戳后缀，仍满足租户内唯一；不阻塞业务。
    String fallback = "CT-" + year + "-T" + System.currentTimeMillis();
    if (contractRepository.hasNo(tenantId, fallback)) {
      throw new IllegalStateException("合同号生成冲突，请重试：" + fallback);
    }
    return fallback;
  }

  private Date parseDate(String s) {
    if (s == null || s.isBlank()) return null;
    try {
      return Date.from(LocalDate.parse(s).atStartOfDay(ZoneOffset.UTC).toInstant());
    } catch (RuntimeException e) {
      throw ContractErrors.of(ContractErrors.CONTRACT_ITEM_INVALID, "日期格式必须为 yyyy-MM-dd：" + s);
    }
  }

  /** 合同报价结果（PO 建单的唯一价格来源）。 */
  public record PriceQuote(
      String contractNo,
      String vendorPartyId,
      Long legalEntityId,
      String currency,
      BigDecimal unitPrice,
      BigDecimal taxRate) {}
}
