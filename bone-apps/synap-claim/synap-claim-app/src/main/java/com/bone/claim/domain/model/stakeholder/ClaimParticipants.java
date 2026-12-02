package com.bone.claim.domain.model.stakeholder;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;

/**
 * 一张赔案的全部干系人（领域读模型）。
 *
 * <p><b>为什么不是裸 {@code List<ClaimStakeholder>}</b>：审核员看到的人员顺序是业务事实（出险人 → 领款人 → 受益人 → 经办人），
 * 不是数据库返回顺序。把排序、按角色取人、清单是否为空这些判定放在领域里，查询服务只负责取数和租户校验；否则每个消费方都要自己排一遍， 早晚会排错。
 *
 * <p><b>聚合边界</b>：构造时校验所有行属于同一 claimId、同一租户（租户字段未加载时不臆断），防止上层把跨案件的行拼成一份清单而不自知。 干系人与案件是「同租户、按 claimId
 * 关联」的独立聚合——案件聚合只持有实名锚点，人员明细 1:N 且不随案件一起加载， 强行塞进案件聚合会让「明细每行 × 每个干系人」膨胀出假行。
 */
public final class ClaimParticipants {

  private final List<ClaimStakeholder> ordered;

  private ClaimParticipants(List<ClaimStakeholder> ordered) {
    this.ordered = ordered;
  }

  /** 空清单：案件存在但未登记干系人（真实空），与「读取失败」是两个状态。 */
  public static ClaimParticipants empty() {
    return new ClaimParticipants(List.of());
  }

  /**
   * 由仓储返回的裸行构造领域清单：校验同案同租户，并按审核顺序稳定排序。
   *
   * @throws IllegalArgumentException 行里有 null、混入别的案件或别的租户时抛出（fail-closed）
   */
  /**
   * 带期望归属的构造：除清单内部一致外，还要求每一行都属于给定案件与租户。
   *
   * <p>调用方已经知道「我要查哪个案件」，却只校验清单内部彼此一致是不够的——仓储/缓存张冠李戴时， 一份整齐的「别的案件」清单也能通过内部校验。把期望值传进来，错配即失败。
   */
  public static ClaimParticipants of(
      Long expectedClaimId, Long expectedTenantId, List<ClaimStakeholder> rows) {
    ClaimParticipants parties = of(rows);
    for (ClaimStakeholder row : parties.ordered()) {
      if (!Objects.equals(expectedClaimId, row.getClaimId())) {
        throw new IllegalArgumentException(
            "干系人不属于目标案件：expected=" + expectedClaimId + " / " + row.getClaimId());
      }
      if (expectedTenantId != null
          && row.getTenantId() != null
          && !expectedTenantId.equals(row.getTenantId())) {
        throw new IllegalArgumentException("干系人不属于目标租户");
      }
    }
    return parties;
  }

  public static ClaimParticipants of(List<ClaimStakeholder> rows) {
    if (rows == null || rows.isEmpty()) {
      return empty();
    }
    ClaimStakeholder first = rows.get(0);
    if (first == null) {
      throw new IllegalArgumentException("干系人清单不得含 null 行");
    }
    Long claimId = first.getClaimId();
    Long tenantId = first.getTenantId();
    for (ClaimStakeholder row : rows) {
      if (row == null) {
        throw new IllegalArgumentException("干系人清单不得含 null 行");
      }
      if (!Objects.equals(claimId, row.getClaimId())) {
        throw new IllegalArgumentException(
            "干系人清单不得混入其它案件：claimId=" + claimId + " / " + row.getClaimId());
      }
      // SDK 部分投影不携带 tenantId：两侧都有值时才校验，不拿缺失字段冒充跨租户。
      if (tenantId != null && row.getTenantId() != null && !tenantId.equals(row.getTenantId())) {
        throw new IllegalArgumentException("干系人清单不得混入其它租户");
      }
    }
    List<ClaimStakeholder> sorted = new ArrayList<>(rows);
    sorted.sort(
        Comparator.comparingInt((ClaimStakeholder s) -> StakeholderRole.orderOf(s.getRole()))
            .thenComparing(s -> s.getId() == null ? 0L : s.getId()));
    return new ClaimParticipants(List.copyOf(sorted));
  }

  /** 按审核顺序排列的只读清单。 */
  public List<ClaimStakeholder> ordered() {
    return ordered;
  }

  /** 指定角色的干系人（可能多个：一张赔案可有多个领款人/受益人）。 */
  public List<ClaimStakeholder> ofRole(StakeholderRole role) {
    if (role == null) {
      return List.of();
    }
    return ordered.stream()
        .filter(s -> role == StakeholderRole.fromCode(s.getRole()).orElse(null))
        .toList();
  }

  public List<ClaimStakeholder> insured() {
    return ofRole(StakeholderRole.INSURED);
  }

  public List<ClaimStakeholder> payees() {
    return ofRole(StakeholderRole.PAYEE);
  }

  public List<ClaimStakeholder> beneficiaries() {
    return ofRole(StakeholderRole.BENEFICIARY);
  }

  /** 是否登记了指定角色——「没登记」必须是领域可判定事实，不能由展示层从字符串猜。 */
  public boolean has(StakeholderRole role) {
    return !ofRole(role).isEmpty();
  }

  public boolean hasPayee() {
    return has(StakeholderRole.PAYEE);
  }

  public int size() {
    return ordered.size();
  }

  public boolean isEmpty() {
    return ordered.isEmpty();
  }
}
