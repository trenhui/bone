package com.bone.aiorch.application;

import com.bone.aiorch.domain.tool.ToolResult;

/**
 * 工具实现（由业务应用提供，注册进执行器后方可被调用）。
 *
 * <p><b>为什么不直接反射调用 ApplicationService</b>：反射调用拿不到契约、无法统一授权与超时，且方法改名会静默失效。 显式实现本接口等于在编译期锁定「这个能力是可被
 * Agent 调用的」这一事实。
 *
 * <p><b>实现约定</b>：
 *
 * <ul>
 *   <li>不得自行判断授权（执行器已判）；如需二次收窄，读 {@link ToolCall#caller()}；
 *   <li>不得抛异常表达业务失败——失败是返回值（{@link ToolResult#failed}），异常只留给编码缺陷；
 *   <li>R2 及以上工具<b>不得在实现里落库</b>：落库是独立的高等级工具，须经人工确认。
 * </ul>
 */
@FunctionalInterface
public interface ToolHandler {

  /** 执行一次调用。 */
  ToolResult execute(ToolCall call);
}
