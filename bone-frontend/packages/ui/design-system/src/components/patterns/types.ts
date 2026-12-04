/**
 * 交互骨架的公共类型。
 *
 * 设计约束（见 openspec/changes/frontend-ui-upgrade-program/design.md §3）：
 * 骨架组件只描述「结构 + 状态 + 行为」，**不发起请求、不判定权限、不持有业务词表**。
 * 词表与权限都由调用方注入，这样 claim 的自研 hooks 与 iam 的 react-query 能共用同一套骨架。
 */

/** 状态语义色档位：业务侧只说「这是什么语义」，颜色由设计系统决定。 */
export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/** 单个状态的展示定义。`code` 是后端枚举值，`label` 是上屏文案，二者不可互相替代。 */
export interface StatusMeta {
  /** 上屏文案（中文/英文由语言包决定，这里放已解析后的字符串）。 */
  label: string;
  /** 语义色档位。 */
  tone: StatusTone;
  /** 悬浮说明：状态含义、允许的下一步。可选。 */
  hint?: string;
}

/**
 * 状态词表：`code -> StatusMeta`。
 *
 * 为什么必须显式传：历史缺陷是批量操作直接写「已完成」这种模型里不存在的状态，
 * 页面看起来成功、数据实际没流转。词表是唯一真源，未登记的状态不允许渲染成正常态。
 */
export type StatusVocabulary = Readonly<Record<string, StatusMeta>>;

/** 批量动作定义。`requiredPermission` 由调用方配合 `can()` 过滤，骨架不做权限判定。 */
export interface BatchAction<Row = unknown> {
  /** 动作标识，与 `run(actionId, keys)` 的第一个参数对应。 */
  id: string;
  /** 按钮文案，例如「批量通过」。 */
  label: string;
  /** 需要的权限码；不传表示不校验（仍建议传，便于后续收口）。 */
  requiredPermission?: string;
  /** 危险动作：按钮标红，确认框默认用危险按钮。 */
  danger?: boolean;
  /** 二次确认文案；`content` 可依选中行动态生成。 */
  confirm?: {
    title: string;
    content?: string | ((rows: Row[]) => string);
  };
}

/** 单行失败原因。 */
export interface BatchFailure {
  key: string;
  reason: string;
}

/** 批量执行结果：成功数、失败明细、可选撤销。 */
export interface BatchResult {
  ok: number;
  failed: BatchFailure[];
  /** 可撤销时提供；骨架负责渲染「撤销」入口，调用方只实现回滚。 */
  undo?: () => Promise<void> | void;
}
