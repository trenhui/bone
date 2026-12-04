package com.bone.procurement.transaction.application;

import com.bone.core.annotation.NoDomainEvent;
import com.bone.core.model.PageResult;
import com.bone.procurement.transaction.application.command.ConvertRequisitionLinesCommand;
import com.bone.procurement.transaction.application.command.CreatePurchaseOrderCommand;
import com.bone.procurement.transaction.application.command.CreateRequisitionCommand;
import com.bone.procurement.transaction.domain.ProcurementErrorCodes;
import com.bone.procurement.transaction.domain.ProcurementErrors;
import com.bone.procurement.transaction.domain.model.requisition.Requisition;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionEvent;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionLine;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionStatus;
import com.bone.procurement.transaction.domain.model.requisition.RequisitionType;
import com.bone.procurement.transaction.domain.port.ApprovalIdentityPort;
import com.bone.procurement.transaction.domain.repository.RequisitionLineRepository;
import com.bone.procurement.transaction.domain.repository.RequisitionRepository;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 请购单应用服务。
 *
 * <p>金额强一致：PR 总额 = Σ 行金额（逐行舍入）。PR 是采购链路的起点，行项目同时是后续寻源、 合同价格与收货数量的业务依据。
 *
 * <p>@NoDomainEvent：本期单库本地事务切片，状态迁移均属内部迁移/终态到达，不发 DomainEvent（E-5.4）。
 */
@Service
@NoDomainEvent
public class RequisitionApplicationService {

  private static final int MONEY_SCALE = 4;

  private final RequisitionRepository repository;
  private final RequisitionLineRepository lineRepository;
  private final OrderNoGenerator noGenerator;
  private final PurchaseOrderApplicationService poService;
  private final ApprovalIdentityPort approvalIdentity;

  /** 默认税码版本：PR 转单时作为 PO 价格快照输入；未配置则不自动下单（制度参数配置化）。 */
  @Value("${bone.procurement.default-tax-code-version:}")
  private String defaultTaxCodeVersion;

  public RequisitionApplicationService(
      RequisitionRepository repository,
      RequisitionLineRepository lineRepository,
      OrderNoGenerator noGenerator,
      PurchaseOrderApplicationService poService,
      ApprovalIdentityPort approvalIdentity) {
    this.repository = repository;
    this.lineRepository = lineRepository;
    this.noGenerator = noGenerator;
    this.poService = poService;
    this.approvalIdentity = approvalIdentity;
  }

  @Transactional
  public Requisition create(CreateRequisitionCommand cmd) {
    RequisitionType type = RequisitionType.of(cmd.requisitionType());
    if (type == RequisitionType.PROJECT
        && (cmd.projectRef() == null || cmd.projectRef().isBlank())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_LINE_INVALID, "项目型请购必须填写项目编号（project_ref）");
    }
    // 资产类必须指定资产管理员/收货人（制度前置校验，而非培训补位）
    if (cmd.assetFlag() && cmd.assetReceiverId() == null) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_ASSET_RECEIVER_REQUIRED, "资产类请购必须指定资产管理员/收货人");
    }
    // 补提必须关联同租户既有 PR，避免产生孤儿需求
    if (cmd.originalPrNo() != null && !cmd.originalPrNo().isBlank()) {
      String ref = cmd.originalPrNo().trim();
      if (!repository.hasNo(cmd.tenantId(), ref)) {
        throw ProcurementErrors.of(
            ProcurementErrorCodes.PR_ORIGINAL_NOT_FOUND, "补提关联的原请购单不存在：" + ref);
      }
    }
    List<RequisitionLine> lines = buildLines(cmd);
    BigDecimal total = sum(lines);
    if (cmd.declaredAmount() != null
        && total.compareTo(cmd.declaredAmount().setScale(MONEY_SCALE, RoundingMode.HALF_UP)) != 0) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_AMOUNT_MISMATCH,
          "请购总额=" + cmd.declaredAmount() + ", 行合计=" + total);
    }

    Requisition r = new Requisition();
    r.setTenantId(cmd.tenantId());
    r.setPrNo(noGenerator.nextPoRequisitionNo(cmd.tenantId()));
    r.setOrgId(cmd.orgId());
    r.setLegalEntityId(cmd.legalEntityId());
    r.setRequesterId(cmd.requesterId());
    r.setPurpose(cmd.purpose());
    r.setAssetFlag(cmd.assetFlag());
    r.setDeliveryAddress(cmd.deliveryAddress());
    r.setAssetReceiverId(cmd.assetReceiverId());
    r.setOriginalPrNo(
        cmd.originalPrNo() == null || cmd.originalPrNo().isBlank()
            ? null
            : cmd.originalPrNo().trim());
    r.setAcceptanceCriteria(cmd.acceptanceCriteria());
    r.setStatus(RequisitionStatus.DRAFT.name());
    r.setTotalAmount(total);
    r.setCurrency(cmd.currency());
    r.setBudgetRef(cmd.budgetRef());
    r.setRequisitionType(type.name());
    r.setProjectRef(type == RequisitionType.PROJECT ? cmd.projectRef().trim() : cmd.projectRef());
    r.setVersion(0);
    Date now = new Date();
    r.setCreatedAt(now);
    r.setUpdatedAt(now);
    Long id = repository.save(r);
    r.setId(id);
    for (RequisitionLine line : lines) {
      line.setRequisitionId(id);
      line.setCreatedAt(now);
      line.setUpdatedAt(now);
      lineRepository.save(line);
    }
    return r;
  }

  @Transactional
  public Requisition submit(Long tenantId, String prNo) {
    Requisition r = load(tenantId, prNo);
    r.setStatus(RequisitionStatus.transition(status(r), RequisitionEvent.SUBMIT).name());
    r.setUpdatedAt(new Date());
    repository.save(r);
    return r;
  }

  /**
   * 审批通过：四眼原则 + 审批留痕 + 目录来源单供应商自动下单。
   *
   * <p>审批人从登录态解析（不读请求体）；无法解析、跨租户或审批人等于请购人时一律拒绝， 且先做身份校验再迁移状态，避免「先改状态后失败」留下脏事实。
   *
   * <p>自动下单：当且仅当全部请购行都带同一目录供应商、且请购单携带法人实体时，审批通过后立即转 PO。多供应商、含人工行或未指定法人时不自动下单，留在 APPROVED 由采购员按行转单。
   * 自动下单失败（如供应商交易资格未开通）整单回滚，审批不生效，避免「已批但无法履约」的半态。
   */
  @Transactional
  public Requisition approve(Long tenantId, String prNo) {
    ApprovalIdentityPort.Actor actor = approvalIdentity.current();
    if (actor == null || actor.userId() == null) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_APPROVER_UNKNOWN, "无法解析审批人身份，禁止审批：" + prNo);
    }
    if (!tenantId.equals(actor.tenantId())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_APPROVAL_FORBIDDEN,
          "审批人租户=" + actor.tenantId() + " 与请购租户=" + tenantId + " 不一致");
    }
    Requisition r = load(tenantId, prNo);
    RequisitionStatus next = RequisitionStatus.transition(status(r), RequisitionEvent.APPROVE);
    if (actor.userId().equals(r.getRequesterId())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_APPROVAL_FORBIDDEN, "四眼原则：审批人不得为请购人本人：" + prNo);
    }
    Date now = new Date();
    r.setStatus(next.name());
    r.setApprovedBy(actor.userId());
    r.setApprovedAt(now);
    r.setUpdatedAt(now);
    repository.save(r);
    Requisition ordered = autoOrderIfCatalogSourced(r);
    return ordered == null ? r : ordered;
  }

  /**
   * 目录来源单供应商 PR 审批后自动下单；否则返回 null 保持 APPROVED。
   *
   * <p>自动下单需要明确法人实体（PO 的归属主体）；PR 未携带 legalEntityId 时不臆造，保持 APPROVED 由采购员转单。
   */
  private Requisition autoOrderIfCatalogSourced(Requisition r) {
    if (r.getLegalEntityId() == null) {
      return null;
    }
    List<RequisitionLine> lines = lineRepository.findByRequisitionId(r.getTenantId(), r.getId());
    if (lines.isEmpty()) {
      return null;
    }
    String vendor = null;
    for (RequisitionLine l : lines) {
      String v = l.getVendorPartyId();
      if (v == null || v.isBlank()) {
        return null;
      }
      if (vendor == null) {
        vendor = v;
      } else if (!vendor.equals(v)) {
        return null;
      }
    }
    // 缺税码版本时不自动下单：避免生成无法下达的 PO（法人与税码都是 PO 快照的必需输入）。
    String taxCodeVersion = defaultTaxCodeVersion();
    if (taxCodeVersion == null) {
      return null;
    }
    return convertInternal(
        r.getTenantId(), r.getPrNo(), null, vendor, r.getLegalEntityId(), taxCodeVersion);
  }

  private String defaultTaxCodeVersion() {
    return defaultTaxCodeVersion == null || defaultTaxCodeVersion.isBlank()
        ? null
        : defaultTaxCodeVersion.trim();
  }

  /**
   * 取消请购：必须由申请人本人确认并填写原因（制度要求取消需申请人确认）。
   *
   * <p>确认人从登录态解析，非申请人的取消一律拒绝；终态（已转单/已取消）由状态机拒绝。
   */
  @Transactional
  public Requisition cancel(Long tenantId, String prNo, String reason, boolean requesterConfirmed) {
    if (!requesterConfirmed) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_CANCEL_NOT_CONFIRMED, "取消请购需申请人确认：" + prNo);
    }
    if (reason == null || reason.isBlank()) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_CANCEL_NOT_CONFIRMED, "取消请购必须填写原因：" + prNo);
    }
    ApprovalIdentityPort.Actor actor = approvalIdentity.current();
    Requisition r = load(tenantId, prNo);
    if (actor == null
        || actor.userId() == null
        || !actor.userId().equals(r.getRequesterId())
        || !tenantId.equals(actor.tenantId())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_APPROVAL_FORBIDDEN, "只有申请人本人可确认取消：" + prNo);
    }
    r.setStatus(RequisitionStatus.transition(status(r), RequisitionEvent.CANCEL).name());
    r.setUpdatedAt(new Date());
    repository.save(r);
    return r;
  }

  /**
   * 拆分需求：把某行的未转单数量切出一张新 PR（DRAFT，关联原 PR），便于分派不同采购员。
   *
   * <p>只允许拆分未转单部分，避免与已转单事实冲突；新 PR 继承表头关键信息与行属性。
   */
  @Transactional
  public Requisition splitLine(Long tenantId, String prNo, int lineNo, BigDecimal quantity) {
    if (quantity == null || quantity.signum() <= 0) {
      throw ProcurementErrors.of(ProcurementErrorCodes.PR_LINE_INVALID, "拆分量必须大于 0");
    }
    Requisition source = load(tenantId, prNo);
    if ("CANCELLED".equals(source.getStatus()) || "CONVERTED".equals(source.getStatus())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.INVALID_TRANSITION, "当前状态不可拆分需求：" + source.getStatus());
    }
    RequisitionLine line =
        lineRepository.findByRequisitionId(tenantId, source.getId()).stream()
            .filter(l -> Integer.valueOf(lineNo).equals(l.getLineNo()))
            .findFirst()
            .orElseThrow(
                () ->
                    ProcurementErrors.of(
                        ProcurementErrorCodes.PR_LINE_INVALID, "请购行不存在：" + lineNo));
    BigDecimal converted =
        line.getConvertedQty() == null ? BigDecimal.ZERO : line.getConvertedQty();
    BigDecimal remaining = line.getQuantity().subtract(converted);
    if (quantity.compareTo(remaining) > 0) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_LINE_INVALID, "拆分数量=" + quantity + " 超过未转单数量=" + remaining);
    }

    Date now = new Date();
    Requisition target = new Requisition();
    target.setTenantId(tenantId);
    target.setPrNo(noGenerator.nextPoRequisitionNo(tenantId));
    target.setOrgId(source.getOrgId());
    target.setRequesterId(source.getRequesterId());
    target.setBuyerId(source.getBuyerId());
    target.setPurpose(source.getPurpose());
    target.setAssetFlag(source.getAssetFlag());
    target.setDeliveryAddress(source.getDeliveryAddress());
    target.setAssetReceiverId(source.getAssetReceiverId());
    target.setOriginalPrNo(source.getPrNo());
    target.setAcceptanceCriteria(source.getAcceptanceCriteria());
    target.setCurrency(source.getCurrency());
    target.setBudgetRef(source.getBudgetRef());
    target.setRequisitionType(source.getRequisitionType());
    target.setProjectRef(source.getProjectRef());
    target.setCategoryId(source.getCategoryId());
    target.setStatus(RequisitionStatus.DRAFT.name());
    target.setVersion(0);
    target.setCreatedAt(now);
    target.setUpdatedAt(now);
    BigDecimal amount = lineAmount(line, quantity);
    target.setTotalAmount(amount);
    repository.save(target);

    RequisitionLine copy = new RequisitionLine();
    copy.setTenantId(tenantId);
    copy.setRequisitionId(target.getId());
    copy.setLineNo(1);
    copy.setItemId(line.getItemId());
    copy.setItemName(line.getItemName());
    copy.setCategoryId(line.getCategoryId());
    copy.setVendorPartyId(line.getVendorPartyId());
    copy.setQuantity(quantity);
    copy.setConvertedQty(BigDecimal.ZERO);
    copy.setUnit(line.getUnit());
    copy.setNetPrice(line.getNetPrice());
    copy.setTaxRate(line.getTaxRate());
    copy.setLineAmount(amount);
    copy.setCurrency(line.getCurrency());
    copy.setVersion(0);
    copy.setCreatedAt(now);
    copy.setUpdatedAt(now);
    lineRepository.save(copy);

    line.setQuantity(line.getQuantity().subtract(quantity));
    line.setLineAmount(lineAmount(line, line.getQuantity()));
    line.setUpdatedAt(now);
    lineRepository.save(line);
    source.setTotalAmount(
        lineRepository.findByRequisitionId(tenantId, source.getId()).stream()
            .map(RequisitionLine::getLineAmount)
            .reduce(BigDecimal.ZERO, BigDecimal::add));
    source.setUpdatedAt(now);
    repository.save(source);
    return target;
  }

  /** 转移采购员：终态不可转移，避免责任真空。 */
  @Transactional
  public Requisition transfer(Long tenantId, String prNo, Long newBuyerId) {
    if (newBuyerId == null) {
      throw ProcurementErrors.of(ProcurementErrorCodes.PR_LINE_INVALID, "转移必须指定新采购员");
    }
    Requisition r = load(tenantId, prNo);
    if ("CANCELLED".equals(r.getStatus()) || "CONVERTED".equals(r.getStatus())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.INVALID_TRANSITION, "当前状态不可转移采购员：" + r.getStatus());
    }
    r.setBuyerId(newBuyerId);
    r.setUpdatedAt(new Date());
    repository.save(r);
    return r;
  }

  /** 主管批量转单：离职/转岗时把某采购员名下未终结需求整体转给接手人。 */
  @Transactional
  public int transferBuyerBulk(Long tenantId, Long fromBuyerId, Long toBuyerId) {
    if (fromBuyerId == null || toBuyerId == null) {
      throw ProcurementErrors.of(ProcurementErrorCodes.PR_LINE_INVALID, "批量转单必须指定原/新采购员");
    }
    if (fromBuyerId.equals(toBuyerId)) {
      throw ProcurementErrors.of(ProcurementErrorCodes.PR_LINE_INVALID, "原采购员与新采购员不能相同");
    }
    Date now = new Date();
    int moved = 0;
    for (Requisition r : repository.findByBuyer(tenantId, fromBuyerId)) {
      if ("CANCELLED".equals(r.getStatus()) || "CONVERTED".equals(r.getStatus())) {
        continue;
      }
      r.setBuyerId(toBuyerId);
      r.setUpdatedAt(now);
      repository.save(r);
      moved++;
    }
    return moved;
  }

  /** 改采购类别：终态不可改，类别变化需在作业台留痕（updatedAt）。 */
  @Transactional
  public Requisition changeCategory(Long tenantId, String prNo, String categoryId) {
    if (categoryId == null || categoryId.isBlank()) {
      throw ProcurementErrors.of(ProcurementErrorCodes.PR_LINE_INVALID, "采购类别不能为空");
    }
    Requisition r = load(tenantId, prNo);
    if ("CANCELLED".equals(r.getStatus()) || "CONVERTED".equals(r.getStatus())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.INVALID_TRANSITION, "当前状态不可改采购类别：" + r.getStatus());
    }
    r.setCategoryId(categoryId.trim());
    r.setUpdatedAt(new Date());
    repository.save(r);
    return r;
  }

  private BigDecimal lineAmount(RequisitionLine line, BigDecimal quantity) {
    BigDecimal net = line.getNetPrice() == null ? BigDecimal.ZERO : line.getNetPrice();
    BigDecimal tax = line.getTaxRate() == null ? BigDecimal.ZERO : line.getTaxRate();
    BigDecimal unitAmount = net.multiply(BigDecimal.ONE.add(tax)).setScale(4, RoundingMode.HALF_UP);
    return unitAmount.multiply(quantity).setScale(MONEY_SCALE, RoundingMode.HALF_UP);
  }

  /** 转采购订单（一次性转剩余全部）：行项目原样带入 PO，保证 PR → PO 的数量/单价可追溯。 */
  @Transactional
  public Requisition convert(Long tenantId, String prNo, String vendorPartyId, Long legalEntityId) {
    return convertInternal(
        tenantId, prNo, null, vendorPartyId, legalEntityId, defaultTaxCodeVersion());
  }

  /**
   * 需求池按行部分转单：可多次调用，累计 convertedQty；全部行转完自动进入 CONVERTED。
   *
   * <p>同一行不得重复出现；数量必须大于 0 且不超过剩余量。转单金额只按所选数量计算， PO 建单失败时事务回滚，convertedQty 与 PR 状态均不前进。
   */
  @Transactional
  public Requisition convertLines(String prNo, ConvertRequisitionLinesCommand cmd) {
    List<ConvertRequisitionLinesCommand.Line> lines = cmd.lines();
    java.util.Set<Integer> seen = new java.util.HashSet<>();
    for (ConvertRequisitionLinesCommand.Line l : lines) {
      if (!seen.add(l.lineNo())) {
        throw ProcurementErrors.of(
            ProcurementErrorCodes.PR_LINE_INVALID, "同一行不能重复转单：lineNo=" + l.lineNo());
      }
    }
    return convertInternal(
        cmd.tenantId(),
        prNo,
        lines,
        cmd.vendorPartyId(),
        cmd.legalEntityId(),
        defaultTaxCodeVersion());
  }

  private Requisition convertInternal(
      Long tenantId,
      String prNo,
      List<ConvertRequisitionLinesCommand.Line> requested,
      String vendorPartyId,
      Long legalEntityId,
      String taxCodeVersion) {
    Requisition r = load(tenantId, prNo);
    RequisitionStatus current = status(r);
    // 状态门禁：未审批/终态直接按既有 invalid_transition 语义拒绝。
    RequisitionStatus.transition(current, RequisitionEvent.CONVERT);

    List<RequisitionLine> all = lineRepository.findByRequisitionId(tenantId, r.getId());
    if (all.isEmpty()) {
      throw ProcurementErrors.of(ProcurementErrorCodes.PR_AMOUNT_MISMATCH, "请购单无行项目，无法转单：" + prNo);
    }
    java.util.Map<Integer, RequisitionLine> byNo = new java.util.HashMap<>();
    for (RequisitionLine l : all) {
      byNo.put(l.getLineNo(), l);
    }

    List<Selected> selected = new ArrayList<>();
    if (requested == null || requested.isEmpty()) {
      for (RequisitionLine l : all) {
        BigDecimal remaining = remaining(l);
        if (remaining.signum() > 0) {
          selected.add(new Selected(l, remaining));
        }
      }
      if (selected.isEmpty()) {
        throw ProcurementErrors.of(ProcurementErrorCodes.PR_LINE_INVALID, "请购单已全部转单，无剩余数量：" + prNo);
      }
    } else {
      for (ConvertRequisitionLinesCommand.Line sel : requested) {
        RequisitionLine line = byNo.get(sel.lineNo());
        if (line == null) {
          throw ProcurementErrors.of(
              ProcurementErrorCodes.PR_LINE_INVALID, "行号不存在：" + sel.lineNo());
        }
        BigDecimal remaining = remaining(line);
        if (sel.quantity().compareTo(remaining) > 0) {
          throw ProcurementErrors.of(
              ProcurementErrorCodes.PR_LINE_INVALID,
              "转单数量=" + sel.quantity() + " 超剩余=" + remaining + "（行 " + sel.lineNo() + "）");
        }
        selected.add(new Selected(line, sel.quantity()));
      }
    }

    BigDecimal total = BigDecimal.ZERO.setScale(MONEY_SCALE, RoundingMode.HALF_UP);
    List<CreatePurchaseOrderCommand.Line> poLines = new ArrayList<>();
    for (Selected s : selected) {
      BigDecimal lineAmount =
          s.line
              .getNetPrice()
              .multiply(s.qty)
              .multiply(BigDecimal.ONE.add(s.line.getTaxRate()))
              .setScale(MONEY_SCALE, RoundingMode.HALF_UP);
      total = total.add(lineAmount);
      poLines.add(
          new CreatePurchaseOrderCommand.Line(
              s.line.getItemId(),
              s.line.getItemName(),
              s.qty,
              s.line.getUnit(),
              s.line.getNetPrice(),
              s.line.getTaxRate()));
    }

    poService.create(
        new CreatePurchaseOrderCommand(
            tenantId,
            r.getOrgId(),
            vendorPartyId,
            legalEntityId,
            r.getPrNo(),
            null,
            "PR_CONVERT",
            total,
            null,
            null,
            null,
            taxCodeVersion,
            r.getBudgetRef(),
            poLines));

    Date now = new Date();
    for (Selected s : selected) {
      s.line.setConvertedQty(convertedOf(s.line).add(s.qty));
      s.line.setUpdatedAt(now);
      lineRepository.save(s.line);
    }
    boolean fullyConverted =
        all.stream().allMatch(l -> convertedOf(l).compareTo(l.getQuantity()) >= 0);
    RequisitionEvent event =
        fullyConverted ? RequisitionEvent.CONVERT : RequisitionEvent.CONVERT_PARTIAL;
    r.setStatus(RequisitionStatus.transition(current, event).name());
    r.setUpdatedAt(now);
    repository.save(r);
    return r;
  }

  private static BigDecimal convertedOf(RequisitionLine line) {
    return line.getConvertedQty() == null ? BigDecimal.ZERO : line.getConvertedQty();
  }

  private static BigDecimal remaining(RequisitionLine line) {
    return line.getQuantity().subtract(convertedOf(line));
  }

  private record Selected(RequisitionLine line, BigDecimal qty) {}

  @Transactional(readOnly = true)
  public PageResult<Requisition> list(Long tenantId, String status, int page, int size) {
    return repository.findPage(tenantId, status, safePage(page), safeSize(size));
  }

  /** 我提交的请购：身份取自登录态，调用方不能通过参数冒充他人。 */
  @Transactional(readOnly = true)
  public PageResult<Requisition> mySubmissions(Long tenantId, String status, int page, int size) {
    ApprovalIdentityPort.Actor actor = requireActor(tenantId);
    return repository.findPageByRequester(
        tenantId, actor.userId(), status, safePage(page), safeSize(size));
  }

  /** 待我审批：SUBMITTED 且排除本人提交（四眼原则）。 */
  @Transactional(readOnly = true)
  public PageResult<Requisition> pendingApproval(Long tenantId, int page, int size) {
    ApprovalIdentityPort.Actor actor = requireActor(tenantId);
    return repository.findPagePendingApproval(
        tenantId, actor.userId(), safePage(page), safeSize(size));
  }

  /** 我处理过的请购：按审批人本人过滤。 */
  @Transactional(readOnly = true)
  public PageResult<Requisition> handledByMe(Long tenantId, int page, int size) {
    ApprovalIdentityPort.Actor actor = requireActor(tenantId);
    return repository.findPageApprovedBy(tenantId, actor.userId(), safePage(page), safeSize(size));
  }

  public java.util.Optional<Requisition> findByNo(Long tenantId, String prNo) {
    return repository.findByNo(tenantId, prNo);
  }

  public List<RequisitionLine> lines(Long tenantId, String prNo) {
    Requisition r = load(tenantId, prNo);
    return lineRepository.findByRequisitionId(tenantId, r.getId());
  }

  private ApprovalIdentityPort.Actor requireActor(Long tenantId) {
    ApprovalIdentityPort.Actor actor = approvalIdentity.current();
    if (actor == null || actor.userId() == null) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_APPROVER_UNKNOWN, "无法解析当前用户身份，禁止按人查询审批视图");
    }
    if (!tenantId.equals(actor.tenantId())) {
      throw ProcurementErrors.of(
          ProcurementErrorCodes.PR_APPROVAL_FORBIDDEN,
          "当前用户租户=" + actor.tenantId() + " 与请求租户=" + tenantId + " 不一致");
    }
    return actor;
  }

  private static int safePage(int page) {
    return Math.max(page, 1);
  }

  private static int safeSize(int size) {
    return Math.min(Math.max(size, 1), 200);
  }

  private List<RequisitionLine> buildLines(CreateRequisitionCommand cmd) {
    List<RequisitionLine> lines = new ArrayList<>();
    int no = 1;
    for (CreateRequisitionCommand.Line l : cmd.lines()) {
      BigDecimal lineAmount =
          l.netPrice()
              .multiply(l.quantity())
              .multiply(BigDecimal.ONE.add(l.taxRate()))
              .setScale(MONEY_SCALE, RoundingMode.HALF_UP);
      RequisitionLine line = new RequisitionLine();
      line.setTenantId(cmd.tenantId());
      line.setLineNo(no++);
      line.setItemId(l.itemId());
      line.setItemName(l.itemName());
      line.setCategoryId(l.categoryId());
      line.setVendorPartyId(l.vendorPartyId());
      line.setQuantity(l.quantity());
      line.setConvertedQty(BigDecimal.ZERO.setScale(6, RoundingMode.HALF_UP));
      line.setUnit(l.unit());
      line.setNetPrice(l.netPrice().setScale(MONEY_SCALE, RoundingMode.HALF_UP));
      line.setTaxRate(l.taxRate());
      line.setLineAmount(lineAmount);
      line.setCurrency(cmd.currency());
      line.setVersion(0);
      lines.add(line);
    }
    return lines;
  }

  private BigDecimal sum(List<RequisitionLine> lines) {
    BigDecimal total = BigDecimal.ZERO.setScale(MONEY_SCALE, RoundingMode.HALF_UP);
    for (RequisitionLine l : lines) {
      total = total.add(l.getLineAmount());
    }
    return total;
  }

  private Requisition load(Long tenantId, String prNo) {
    return repository
        .findByNo(tenantId, prNo)
        .orElseThrow(() -> new IllegalArgumentException("请购单不存在：" + prNo));
  }

  private static RequisitionStatus status(Requisition r) {
    return RequisitionStatus.valueOf(r.getStatus());
  }
}
