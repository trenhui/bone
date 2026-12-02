package com.bone.claim.domain.model.stakeholder;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 赔付收款人决议策略（「钱付给谁」的唯一领域口径）。
 *
 * <p><b>为什么不写死一条链路</b>：不同保司/合同的受领口径不同——有的先找实际领款人，有的以合同受益人为准。
 * 把顺序写进代码等于替业务选定口径，配错就是错赔。故顺序是租户级配置（{@code PAYEE_RESOLUTION} 的 {@code
 * config_json}），本类只负责「把配置解析成合法顺序 + 按该顺序在干系人清单上做决议」。
 *
 * <p><b>默认顺序</b>：{@link StakeholderRole#PAYEE} → {@link StakeholderRole#BENEFICIARY} → {@link
 * StakeholderRole#INSURED}。 无配置、未开启、配置非法都回落这一条，行为与「未引入本策略前」一致（不新增拒绝）。
 *
 * <p><b>多候选不猜</b>：同一优先级命中多行（一张赔案可有多个领款人/受益人按份额受领），按最小 id 取第一个等于替业务分配份额， 属于错赔风险 ⇒ 判 {@link
 * Status#AMBIGUOUS}，由调用方 fail-closed。「没登记」与「登记了但选不出」是两个不同状态，不得合并。
 */
public final class PayeePolicy {

  /** 可进入收款顺序的角色；报案人/申请人不是受领主体，配进来一律拒绝。 */
  private static final Set<StakeholderRole> ALLOWED =
      Set.of(StakeholderRole.PAYEE, StakeholderRole.BENEFICIARY, StakeholderRole.INSURED);

  /** 默认顺序：实际领款人 → 合同受益人 → 出险人。 */
  public static final List<StakeholderRole> DEFAULT_ORDER =
      List.of(StakeholderRole.PAYEE, StakeholderRole.BENEFICIARY, StakeholderRole.INSURED);

  /** config_json 中的顺序键；值为逗号分隔字符串或字符串数组，元素接受枚举名/中文名/编码。 */
  public static final String CONFIG_KEY_ORDER = "order";

  private final List<StakeholderRole> order;
  private final Map<String, String> rejected;

  private PayeePolicy(List<StakeholderRole> order, Map<String, String> rejected) {
    this.order = order;
    this.rejected = rejected;
  }

  public static PayeePolicy defaults() {
    return new PayeePolicy(DEFAULT_ORDER, Map.of());
  }

  /** 从已解析的 config_json 构造。非法项逐条拒绝并说明后果；全部非法时整段回落默认顺序， 绝不把「配了不生效」伪装成「配对了」。 */
  public static PayeePolicy from(Map<String, Object> config) {
    if (config == null || config.isEmpty()) {
      return defaults();
    }
    Object raw = config.get(CONFIG_KEY_ORDER);
    if (raw == null) {
      return defaults();
    }
    List<String> tokens = new ArrayList<>();
    if (raw instanceof List<?> list) {
      for (Object item : list) {
        if (item != null) {
          tokens.add(item.toString());
        }
      }
    } else {
      for (String item : raw.toString().split("[,，]")) {
        if (!item.isBlank()) {
          tokens.add(item.trim());
        }
      }
    }
    Map<String, String> rejected = new LinkedHashMap<>();
    Set<StakeholderRole> parsed = new LinkedHashSet<>();
    for (String token : tokens) {
      StakeholderRole role = parseRole(token);
      if (role == null || !ALLOWED.contains(role)) {
        rejected.put(
            token,
            "不是可受领角色（仅 PAYEE/领款人、BENEFICIARY/受益人、INSURED/出险人）；已忽略该项。"
                + "后果：若整段只有这些值，收款顺序回落到默认「领款人→受益人→出险人」");
        continue;
      }
      if (!parsed.add(role)) {
        rejected.put(token, "重复角色；同一角色只在首次出现的位置生效");
      }
    }
    if (parsed.isEmpty()) {
      rejected.putIfAbsent(CONFIG_KEY_ORDER, "没有可用角色；整段配置未生效，已回落默认「领款人→受益人→出险人」");
      return new PayeePolicy(DEFAULT_ORDER, Map.copyOf(rejected));
    }
    return new PayeePolicy(List.copyOf(parsed), Map.copyOf(rejected));
  }

  /** 生效顺序（只读）。 */
  public List<StakeholderRole> order() {
    return order;
  }

  /** 被拒绝的配置项及原因；无拒绝项时为空。 */
  public Map<String, String> rejected() {
    return rejected;
  }

  public boolean fullyApplied() {
    return rejected.isEmpty();
  }

  /** 按生效顺序在一份已做归属校验的干系人清单上决议收款人。 */
  public Resolution resolve(ClaimParticipants participants) {
    if (participants == null || participants.isEmpty()) {
      // 案件存在但未登记干系人：这是「真实空」，不是决议失败。
      return Resolution.none();
    }
    for (StakeholderRole role : order) {
      List<ClaimStakeholder> candidates = participants.ofRole(role);
      if (candidates.isEmpty()) {
        continue;
      }
      if (candidates.size() > 1) {
        return Resolution.ambiguous(role, candidates.size());
      }
      return Resolution.resolved(candidates.get(0), role);
    }
    return Resolution.none();
  }

  private static StakeholderRole parseRole(String token) {
    String normalized = token == null ? "" : token.trim();
    for (StakeholderRole role : ALLOWED) {
      if (role.name().equalsIgnoreCase(normalized) || role.label().equals(normalized)) {
        return role;
      }
    }
    return StakeholderRole.fromCode(normalized).orElse(null);
  }

  /** 决议状态。{@code NONE} 表示清单里没有可受领角色，不是读取失败。 */
  public enum Status {
    RESOLVED,
    AMBIGUOUS,
    NONE
  }

  /** 决议结果：只有 RESOLVED 才带人选；AMBIGUOUS 带原因供调用方 fail-closed。 */
  public record Resolution(
      Status status, ClaimStakeholder stakeholder, StakeholderRole sourceRole, String reason) {

    private static final Resolution NONE =
        new Resolution(Status.NONE, null, null, "案件未登记领款人/受益人/出险人，无收款人可决议");

    static Resolution none() {
      return NONE;
    }

    static Resolution resolved(ClaimStakeholder stakeholder, StakeholderRole sourceRole) {
      return new Resolution(Status.RESOLVED, stakeholder, sourceRole, null);
    }

    static Resolution ambiguous(StakeholderRole role, int count) {
      return new Resolution(
          Status.AMBIGUOUS,
          null,
          role,
          "同一优先级存在 " + count + " 位" + role.label() + "，按份额受领的对象不能由系统代选；请先在干系人清单中明确唯一收款人");
    }

    public boolean resolved() {
      return status == Status.RESOLVED;
    }

    public boolean ambiguous() {
      return status == Status.AMBIGUOUS;
    }
  }
}
