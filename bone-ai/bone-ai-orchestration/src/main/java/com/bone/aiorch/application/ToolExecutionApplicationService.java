package com.bone.aiorch.application;

import com.bone.aiorch.domain.tool.ToolAuthorization;
import com.bone.aiorch.domain.tool.ToolCaller;
import com.bone.aiorch.domain.tool.ToolContract;
import com.bone.aiorch.domain.tool.ToolExecutionStatus;
import com.bone.aiorch.domain.tool.ToolRegistry;
import com.bone.aiorch.domain.tool.ToolResult;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 工具执行闸门：Agent 与业务能力之间唯一的执行入口（授权 → 校验 → 超时 → 审计）。
 *
 * <p><b>它解决的真实问题</b>：此前「模型可调用哪些能力」由提示词和一段 {@code switch(toolId)} 决定——没有 schema、
 * 没有调用方身份、没有超时、没有审计，任何一次越权都只能靠人读日志发现。本类把这四项做成结构：不在注册表里不可达、 风险等级高于委托上限直接拒、超过契约 timeout 强制中断、每次终态留审计。
 *
 * <p><b>顺序不可调换</b>：先授权后校验。反过来的话，越权调用会先被执行器的 schema 校验「验证」一遍，
 * 日志里就出现了「有人试图调用付款工具且参数合法」这类本不该产生的信息，且校验本身会消耗不可信的模型输出。
 *
 * <p><b>R3 不执行</b>：需要人工审批的动作（提交审查结论、发起审批）在这里直接返回 {@code PENDING_APPROVAL}， 由编排器挂 HITL
 * 后恢复；本类<b>不</b>创建审批单——那是工作流与 HITL 子域的职责，放在这里会让执行器依赖状态存储。
 *
 * <p><b>R4 永不可达</b>：签署、付款、授标、赔付类工具即使注册进来，也只会得到 {@code DENIED}；保留注册是为了让工具面 完整可见（人可读、Agent
 * 不可调），而不是允许放开。
 *
 * <p><b>超时只保证「调用方不再等待」，不保证副作用已停止</b>：因此只有 {@code idempotent=true} 的工具允许超时后重试，
 * 非幂等工具超时按「结果未知」处理，必须人工核查。幂等键由 {@link ToolInputDigest} 给出并写入审计， 使重试在未来的持久化表里可以被真正去重，而不是只靠契约上一个布尔声明。
 */
public class ToolExecutionApplicationService implements AutoCloseable {

  private static final Logger log = LoggerFactory.getLogger(ToolExecutionApplicationService.class);

  private final ToolRegistry registry = new ToolRegistry();
  // 并发容器：注册发生在装配期（单线程），读取发生在每次调用（多线程），二者不能裸用 HashMap。
  private final Map<String, ToolHandler> handlers = new ConcurrentHashMap<>();
  private final Map<String, ToolSchemaValidator> inputValidators = new ConcurrentHashMap<>();
  private final ToolCallAuditPort audit;
  private final ExecutorService executor;
  private final boolean ownsExecutor;

  /** 生产装配用：自带守护线程池（不阻塞 JVM 退出）。 */
  public ToolExecutionApplicationService() {
    this(new Slf4jToolCallAudit());
  }

  public ToolExecutionApplicationService(ToolCallAuditPort audit) {
    this(audit, newDaemonExecutor(), true);
  }

  /** 测试/宿主托管线程池用：不拥有 executor，close 时不得替别人关池。 */
  public ToolExecutionApplicationService(ToolCallAuditPort audit, ExecutorService executor) {
    this(audit, executor, false);
  }

  private ToolExecutionApplicationService(
      ToolCallAuditPort audit, ExecutorService executor, boolean ownsExecutor) {
    if (executor == null) {
      throw new IllegalArgumentException("executor 不得为空");
    }
    // 审计出口缺省落日志：宁可留不住也要留痕，不允许「没配审计所以不记」。
    this.audit = audit == null ? new Slf4jToolCallAudit() : audit;
    if (!this.audit.isDurable()) {
      // 一次性明说，而不是等验收时才发现：日志出口能观测、不能追溯。
      log.warn(
          "工具审计未持久化（实现 {}）：可做运行观测，不满足「事后可追溯」的审计要求；审计表落地前不得对外声称已审计",
          this.audit.getClass().getSimpleName());
    }
    this.executor = executor;
    this.ownsExecutor = ownsExecutor;
  }

  /** 审计是否持久化（就绪检查与验收读这个值，不看「端口是否存在」）。 */
  public boolean auditDurable() {
    return audit.isDurable();
  }

  /**
   * 注册工具（装配期调用，fail-fast）。
   *
   * <p>注册即校验：schema 必须可解析、契约必须完整、同名同版本不得重复——这三件事都在启动时暴露， 而不是等到模型真的调了它才 500。
   *
   * @throws IllegalArgumentException schema 非法（不可解析 / 根非对象 / 含不支持的 type）
   * @throws IllegalStateException 同名同版本重复注册
   */
  public synchronized void register(ToolContract contract, ToolHandler handler) {
    if (contract == null || handler == null) {
      throw new IllegalArgumentException("contract 与 handler 均不得为空");
    }
    ToolSchemaValidator inputValidator =
        ToolSchemaValidator.compile(contract.inputSchema(), contract.key());
    // 先编译 schema 再入表：编译失败时不得留下「注册了一半」的契约。
    registry.register(contract);
    handlers.put(contract.key(), handler);
    inputValidators.put(contract.key(), inputValidator);
    log.info(
        "工具注册成功 tool={} risk={} idempotent={} timeout={}ms",
        contract.key(),
        contract.riskLevel(),
        contract.idempotent(),
        contract.timeoutMs());
  }

  /**
   * 执行一次工具调用。
   *
   * <p>恒返回 {@link ToolResult}：授权拒绝、入参不合法、工具报错、超时都以结果表达，不抛异常—— 编排器需要据此分支（重试 / 升级 / 停等），异常栈里没有这些信息。
   */
  public ToolResult invoke(
      String name, String version, String inputJson, ToolCaller caller, String traceId) {
    long startedAt = System.nanoTime();
    String requestedKey = name + "@" + version;
    String callerTag = caller == null ? "unknown" : caller.auditTag();
    // 指纹在判定之前就计算：被拒的调用同样需要「他带着什么入参来敲门」的证据。
    // 只算指纹不落原文——入参里有证件号与金额，审计表不能成为第二份敏感数据副本。
    String inputDigest = ToolInputDigest.digestOf(inputJson);
    String idempotencyKey =
        inputJson == null
            ? null
            : ToolInputDigest.idempotencyKey(requestedKey, callerTag, inputJson);

    Optional<ToolContract> found = registry.find(name, version);
    if (found.isEmpty()) {
      // 未注册即不可达：这是「Agent 不能访问任意能力」的结构保证，不是参数错误。
      return finish(
          requestedKey,
          traceId,
          caller,
          startedAt,
          inputDigest,
          idempotencyKey,
          ToolResult.denied("工具未在注册表中，Agent 不可调用: " + requestedKey));
    }
    ToolContract contract = found.get();
    if (!ToolAuthorization.permits(contract, caller == null ? null : caller.riskCeiling())) {
      return finish(
          contract.key(),
          traceId,
          caller,
          startedAt,
          inputDigest,
          idempotencyKey,
          ToolResult.denied(
              "授权不足: "
                  + contract.key()
                  + " 为 "
                  + contract.riskLevel()
                  + "，委托上限 "
                  + (caller == null ? "缺失" : caller.riskCeiling())
                  + "（重试无效，需升级授权）"));
    }
    if (!contract.riskLevel().isAutonomous()) {
      // R3：语义上「允许这次操作，但必须人签字」。这里不执行，避免模型用一次工具调用绕过审批。
      return finish(
          contract.key(),
          traceId,
          caller,
          startedAt,
          inputDigest,
          idempotencyKey,
          ToolResult.pendingApproval(
              contract.key() + " 属 " + contract.riskLevel() + "，需人工审批后执行（已挂起，未产生副作用）"));
    }

    Optional<String> violation = inputValidators.get(contract.key()).violation(inputJson);
    if (violation.isPresent()) {
      return finish(
          contract.key(),
          traceId,
          caller,
          startedAt,
          inputDigest,
          idempotencyKey,
          ToolResult.failed("入参不满足契约 schema: " + violation.get()));
    }

    ToolCall call = new ToolCall(contract, inputJson, caller, traceId);
    ToolResult result = executeWithTimeout(contract, call);
    return finish(contract.key(), traceId, caller, startedAt, inputDigest, idempotencyKey, result);
  }

  /** 已注册契约（工具面展示用，按 key 排序）。 */
  public List<ToolContract> contracts() {
    return registry.contracts();
  }

  /** Agent 可调用的契约（已剔除 R4）。 */
  public List<ToolContract> agentCallableContracts() {
    return registry.agentCallableContracts();
  }

  private ToolResult executeWithTimeout(ToolContract contract, ToolCall call) {
    Future<ToolResult> future = executor.submit(() -> handlers.get(contract.key()).execute(call));
    try {
      ToolResult result = future.get(contract.timeoutMs(), TimeUnit.MILLISECONDS);
      if (result == null) {
        // 实现返回 null 属编码缺陷，但生产上必须转成结果而不是 NPE 打穿整条链路。
        return ToolResult.failed("工具实现返回 null（编码缺陷）: " + contract.key());
      }
      return result;
    } catch (TimeoutException e) {
      future.cancel(true);
      return contract.idempotent()
          ? ToolResult.timeout(
              "超过契约超时 " + contract.timeoutMs() + "ms（幂等工具，可安全重试）: " + contract.key())
          : ToolResult.timeout(
              "超过契约超时 "
                  + contract.timeoutMs()
                  + "ms（非幂等工具，副作用状态未知，禁止自动重试，需人工核查）: "
                  + contract.key());
    } catch (ExecutionException e) {
      Throwable cause = e.getCause() == null ? e : e.getCause();
      log.warn("工具执行抛出异常 tool={} trace={}", contract.key(), call.traceId(), cause);
      return ToolResult.failed(
          "工具实现抛出异常: " + cause.getClass().getSimpleName() + ": " + cause.getMessage());
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      future.cancel(true);
      return ToolResult.failed("调用线程被中断，工具结果未知（需人工核查）: " + contract.key());
    }
  }

  /** 收口：写审计 + 输出一条可定位的结果（审计失败不影响结论）。 */
  private ToolResult finish(
      String toolKey,
      String traceId,
      ToolCaller caller,
      long startedAtNanos,
      String inputDigest,
      String idempotencyKey,
      ToolResult result) {
    long durationMs = (System.nanoTime() - startedAtNanos) / 1_000_000L;
    try {
      audit.record(
          new ToolCallAttempt(
              toolKey,
              traceId,
              caller == null ? "unknown" : caller.auditTag(),
              result.status(),
              inputDigest,
              idempotencyKey,
              durationMs,
              result.note(),
              Instant.now()));
    } catch (RuntimeException e) {
      log.error("工具审计失败（不影响调用结论） tool={} trace={}", toolKey, traceId, e);
    }
    if (result.status() != ToolExecutionStatus.SUCCEEDED) {
      log.warn(
          "工具调用未成功 tool={} trace={} status={} cost={}ms note={}",
          toolKey,
          traceId,
          result.status(),
          durationMs,
          result.note());
    }
    return result;
  }

  @Override
  public void close() {
    if (ownsExecutor) {
      executor.shutdownNow();
    }
  }

  private static ExecutorService newDaemonExecutor() {
    return Executors.newCachedThreadPool(
        runnable -> {
          Thread thread = new Thread(runnable, "bone-tool-exec");
          // 守护线程：工具池不应阻止 JVM 退出（否则测试与优雅停机都会被卡住）。
          thread.setDaemon(true);
          return thread;
        });
  }
}
