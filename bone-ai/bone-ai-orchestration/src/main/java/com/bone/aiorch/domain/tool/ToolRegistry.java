package com.bone.aiorch.domain.tool;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 工具注册表：Agent 可调用能力的唯一清单。
 *
 * <p><b>为什么必须有注册表而不是「按名字反射调用」</b>：注册表是授权的作用域——不在表内的工具即不可达， 这样「Agent 不能访问任意 URL /
 * 数据库」就变成了结构事实，而不是提示词里的请求。
 *
 * <p><b>同 name 不同 version 视为两个工具</b>：升级契约不能悄悄改变在途任务的行为；旧版本在被显式下线前保持可用。
 *
 * <p><b>线程安全</b>：注册发生在装配期，读取发生在每次调用，使用并发容器避免读写竞争； 但不允许运行期「热替换同名同版本」——那会让正在执行的任务换掉契约。
 */
public final class ToolRegistry {

  private final ConcurrentHashMap<String, ToolContract> contracts = new ConcurrentHashMap<>();

  /**
   * 注册工具契约。
   *
   * @throws IllegalStateException 同名同版本重复注册（覆盖会改变在途任务的契约语义）
   */
  public void register(ToolContract contract) {
    if (contract == null) {
      throw new IllegalArgumentException("contract 不得为空");
    }
    ToolContract existing = contracts.putIfAbsent(contract.key(), contract);
    if (existing != null) {
      throw new IllegalStateException("工具重复注册: " + contract.key() + "：覆盖会静默改变在途任务的契约，请提升 version");
    }
  }

  /** 精确查找（name + version）。 */
  public Optional<ToolContract> find(String name, String version) {
    if (name == null || version == null) {
      return Optional.empty();
    }
    return Optional.ofNullable(contracts.get(name + "@" + version));
  }

  /** 取工具，缺失即抛：调用方拿到 null 再去猜「是不是没注册」是生产事故的常见来源。 */
  public ToolContract require(String name, String version) {
    return find(name, version)
        .orElseThrow(
            () ->
                new IllegalArgumentException("未注册的工具: " + name + "@" + version + "（不在注册表的工具不可调用）"));
  }

  /** 全部契约（按 key 排序，保证装配与测试可复现）。 */
  public List<ToolContract> contracts() {
    List<ToolContract> all = new ArrayList<>(contracts.values());
    all.sort(Comparator.comparing(ToolContract::key));
    return List.copyOf(all);
  }

  /** Agent 可能调用到的契约（已剔除 R4 永久封闭项），供工具面展示。 */
  public List<ToolContract> agentCallableContracts() {
    return contracts().stream().filter(ToolContract::agentCallable).toList();
  }

  public int size() {
    return contracts.size();
  }
}
