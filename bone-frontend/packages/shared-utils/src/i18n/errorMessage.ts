/**
 * 后端错误 → 用户可见文案（国际化设计方案 §3 回退链）。
 *
 * <p><b>回退链</b>：{@code errors.<errorCode>} 译文 → 调用方传入的中文 fallback。
 *
 * <p><b>为什么不能直接展示后端 message</b>：后端 {@code message} 恒为中文——契约里它是 fallback
 * 而非展示文案（英文用户会看到中文），且形如 {@code SYS_CONFIG_NOT_FOUND: 42} 带码前缀，不适合直接给用户看。
 *
 * <p><b>为什么用 i18n 单例、而不是把 {@code t} 传进来</b>：错误提示是命令式 toast，不参与 React 重渲染；
 * 若要求传 {@code t}，每个 catch 都得先取 hooks，会把这些纯函数绑死在组件里。
 */
import i18n from 'i18next';

/**
 * 从任意错误对象里取稳定业务码。
 *
 * <p>两条来源：{@code error.errorCode}（{@code createApiClient} 响应拦截器挂上的）与
 * {@code error.response.data.data.errorCode}（未走拦截器时的原始 {@code ApiResponse<ProblemDetail>}）。
 */
function extractErrorCode(error: unknown): string | undefined {
  const err = error as {
    errorCode?: unknown;
    response?: { data?: { data?: { errorCode?: unknown } } };
  } | null;
  const direct = err?.errorCode;
  if (typeof direct === 'string' && direct.length > 0) {
    return direct;
  }
  const nested = err?.response?.data?.data?.errorCode;
  return typeof nested === 'string' && nested.length > 0 ? nested : undefined;
}

/**
 * 从后端 ProblemDetail 里拼出「给用户看」的校验明细。
 *
 * <p>{@code errors.COMMON_VALIDATION_FAILED} 等译文带 {@code {{errors}}} 占位符；
 * 若调用 {@code i18n.t} 时不传插值变量，i18next 会原样保留 {@code {{errors}}}，
 * 用户就会看到「参数校验失败：{{errors}}」这种没渲染的模板串——比不提示更糟。
 */
function extractErrorDetail(error: unknown): string {
  const err = error as {
    response?: { data?: { data?: { detail?: unknown; errors?: unknown }; message?: unknown } };
  } | null;
  const data = err?.response?.data?.data as
    | { detail?: unknown; errors?: unknown }
    | undefined;
  const raw = data?.errors;
  if (Array.isArray(raw) && raw.length > 0) {
    const parts = raw
      .map((e) => {
        const item = e as { field?: unknown; message?: unknown };
        const field = typeof item?.field === 'string' ? item.field : '';
        const message = typeof item?.message === 'string' ? item.message : '';
        if (field && message) return `${field}: ${message}`;
        return field || message;
      })
      .filter((s): s is string => Boolean(s));
    if (parts.length > 0) return parts.join('；');
  }
  if (typeof data?.detail === 'string' && data.detail.length > 0) {
    return data.detail;
  }
  const topMessage = err?.response?.data?.message;
  return typeof topMessage === 'string' ? topMessage : '';
}

/**
 * 从后端消息里取「可读原因」，用于译文缺失时的兜底。
 *
 * <p>回退链的最后一级原本直接用调用方的通用文案（如「保存失败」），
 * 用户因此看不到后端其实已经说清楚的原因（实证：质量规则表达式非法 →
 * 只弹「保存质量规则失败」，而 400 里写着「规则表达式无法解析: 片段不是 k=v 形式」）。
 * 取后端消息比通用文案更有信息量，且与通用文案同为中文，不引入新的语言问题。
 */
/**
 * axios / fetch 自己生成的机械英文文案——不是后端 message，绝不能展示给用户。
 *
 * <p>实证：网关未启动时代理返回 500 且无响应体，axios 抛出
 * `Request failed with status code 500`，`resolveErrorMessage` 把它当"后端明细"原样弹出，
 * 用户看到英文错误而没有中文兜底。同理还有 `Network Error`、`timeout of Nms exceeded`。
 * 这些只表达"链路不通"，用调用方的中文 fallback（如「材料列表加载失败」）替代更准确。
 * 注意只过滤机械串，后端真实英文 message 不受影响（本系统后端 message 恒为中文）。
 */
const MECHANICAL_CLIENT_ERROR =
  /^(Request failed with status code \d+|Network Error|timeout of \d+ms exceeded|Failed to fetch|Load failed)$/i;

function extractBackendMessage(error: unknown): string {
  const err = error as {
    displayMessage?: unknown;
    message?: unknown;
    response?: { data?: { message?: unknown } };
  } | null;
  const candidates = [err?.displayMessage, err?.response?.data?.message, err?.message];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) {
      const text = c.trim();
      if (MECHANICAL_CLIENT_ERROR.test(text)) continue;
      return text;
    }
  }
  return '';
}

/** 去掉 `SOME_CODE: ` 前缀（业务码已由 i18n 承担，前缀对用户是噪音）。 */
function stripErrorCodePrefix(text: string): string {
  return text.replace(/^[A-Z][A-Z0-9_]{2,}:\s*/, '');
}

/**
 * 限流业务码 → 带等待秒数的专用译文 key。
 *
 * <p>为什么用独立 key 而不是在通用译文后拼中文后缀：本模块的服务对象含英文用户，
 * 后端 message 与调用方 fallback 都是中文（文件头已说明），若在这里硬编码"（约 N 秒后重试）"
 * 会让英文界面出现中文。独立 key 让中英文各自翻译，且无 Retry-After 时仍走通用译文、零回归。
 */
const RATE_LIMIT_RETRY_KEYS: Readonly<Record<string, string>> = {
  COMMON_RATE_LIMITED: 'errors.COMMON_RATE_LIMITED_RETRY',
  GW_RATE_LIMITED: 'errors.COMMON_RATE_LIMITED_RETRY',
};

/**
 * 取 Retry-After 的 delta-seconds（RFC 9110 允许「秒数」或「HTTP 日期」两种形态）。
 *
 * <p>只认纯数字秒：日期形态无法可靠转成"还有几秒"（要解析并减当前时间，且客户端时钟可能不准），
 * 保守返回 null 让文案退回通用「请稍后重试」。上界 86400（1 天）过滤异常值，避免误导用户死等。
 * retryAfter 由 `createApiClient` 429 拦截器透传（见 shared-services/apiClient.ts）。
 */
function retryAfterSeconds(error: unknown): number | null {
  const err = error as { retryAfter?: unknown } | null;
  const raw = err?.retryAfter;
  if (typeof raw !== 'number' && typeof raw !== 'string') return null;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return null;
  const seconds = Number(text);
  return Number.isFinite(seconds) && seconds > 0 && seconds <= 86400 ? seconds : null;
}

/**
 * 解析错误提示文案。
 *
 * @param error 任意捕获到的错误（通常是 axios 错误）
 * @param fallback 无码或译文缺失时的兜底文案（中文，与后端 message 同一契约层）
 */
export function resolveErrorMessage(error: unknown, fallback: string): string {
  const errorCode = extractErrorCode(error);
  if (errorCode) {
    // 限流 + 可解析的 Retry-After 秒数：优先用带秒数的专用译文（中英文各自措辞）。
    //  translators 若未提供该 key，i18next 返回 defaultValue 空串，自然落回通用译文。
    const retryKey = RATE_LIMIT_RETRY_KEYS[errorCode];
    const seconds = retryKey ? retryAfterSeconds(error) : null;
    if (retryKey && seconds != null) {
      const withSeconds = i18n.t(retryKey, { defaultValue: '', seconds });
      if (typeof withSeconds === 'string' && withSeconds.length > 0) {
        return withSeconds;
      }
    }
    // defaultValue 给空串：i18next 在键缺失时会回传 key 本身（'errors.XXX'），不能直接展示
    const translated = i18n.t(`errors.${errorCode}`, {
      defaultValue: '',
      errors: extractErrorDetail(error),
    });
    if (typeof translated === 'string' && translated.length > 0) {
      return translated;
    }
  }
  // 译文缺失：先试后端明细（更有信息量），再退到调用方文案
  const detail = extractErrorDetail(error) || extractBackendMessage(error);
  const cleaned = stripErrorCodePrefix(detail);
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * 只取业务码，供需要按码分支的场景（如 409 冲突跳表单校验、404 关闭抽屉）使用。
 */
export function resolveErrorCode(error: unknown): string | undefined {
  return extractErrorCode(error);
}
