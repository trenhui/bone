package com.bone.claim.infrastructure.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/** 决策异步执行的专用线程池（与调度、Outbox 中继隔离，避免相互拖垮）。 */
@Configuration
public class DecisionAsyncConfig {

  /** 决策可能含秒级 LLM 调用：有界队列 + 明确上限，排队溢出直接拒绝而不是无限堆积。 */
  @Bean("decisionAsyncExecutor")
  public ThreadPoolTaskExecutor decisionAsyncExecutor() {
    ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
    executor.setCorePoolSize(2);
    executor.setMaxPoolSize(4);
    executor.setQueueCapacity(64);
    executor.setThreadNamePrefix("claim-decision-");
    executor.setWaitForTasksToCompleteOnShutdown(true);
    executor.setAwaitTerminationSeconds(20);
    executor.initialize();
    return executor;
  }
}
