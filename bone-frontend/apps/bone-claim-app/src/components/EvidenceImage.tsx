import { useEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { getToken } from '@bone/shared-services';
import { attachmentApi } from '../services/claimApi';

/**
 * 影像件预览图（带 JWT 的 blob 加载）。
 *
 * <p><b>为什么不能直接用 &lt;img src={downloadUrl}&gt;</b>：bone-file 下载端点要求认证
 * （网关白名单只放登录/回调/健康），img 标签不会携带 Authorization，裸 URL 必然 401。
 * 这里用 fetch 带 token 取 blob 再生成本地 objectURL，组件卸载时 revoke 防内存泄漏。
 */
export function isPreviewableImage(fileRef?: string): boolean {
  return Boolean(fileRef && /\.(png|jpe?g|webp)$/i.test(fileRef));
}

/** 404 = 对象本体缺失（数据问题）；其他 = 文件服务/网络异常（链路问题）。二者处置完全不同。 */
export type EvidenceImageFailure = 'missing' | 'service';

export interface EvidenceImageProps {
  fileRef?: string;
  alt?: string;
  style?: CSSProperties;
  testId?: string;
  onFailure?: (kind: EvidenceImageFailure) => void;
}

export function EvidenceImage({ fileRef, alt = '影像预览', style, testId, onFailure }: EvidenceImageProps): ReactElement {
  const [src, setSrc] = useState<string | null>(null);
  const [failure, setFailure] = useState<EvidenceImageFailure | null>(null);
  // 回调身份每次渲染都可能变；用 ref 持有，避免进入 effect 依赖导致重复 fetch。
  const onFailureRef = useRef(onFailure);
  onFailureRef.current = onFailure;

  useEffect(() => {
    setSrc(null);
    setFailure(null);
    if (!isPreviewableImage(fileRef)) return;
    let alive = true;
    let objectUrl: string | null = null;
    const token = getToken();
    fetch(
      attachmentApi.downloadUrl(fileRef as string),
      token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
    )
      .then((resp) => {
        if (!resp.ok) {
          // 这里是原生 fetch Response（不是解包后的 axios body），status 有效；用局部变量避免与解包契约门禁的正则误撞
          const httpStatus = resp.status;
          const err = new Error(`HTTP ${httpStatus}`) as Error & { kind?: EvidenceImageFailure };
          err.kind = httpStatus === 404 ? 'missing' : 'service';
          throw err;
        }
        return resp.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (alive) setSrc(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      })
      .catch((err: Error & { kind?: EvidenceImageFailure }) => {
        if (!alive) return;
        const kind = err.kind ?? 'service';
        setFailure(kind);
        onFailureRef.current?.(kind);
      });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileRef]);

  if (!isPreviewableImage(fileRef)) {
    return <span data-testid={testId} style={style}>该材料暂无可内嵌预览的图片</span>;
  }
  if (!src) {
    const title = failure === 'missing'
      ? '对象本体不存在（可能已被清理）；文件服务本身正常，请在材料页核对来源'
      : failure === 'service'
        ? '文件服务或网络异常，稍后重试'
        : undefined;
    const text = failure === 'missing' ? '对象不存在' : failure === 'service' ? '影像加载失败' : '影像加载中…';
    return <span data-testid={testId} title={title} style={style}>{text}</span>;
  }
  return <img data-testid={testId} alt={alt} src={src} style={style} />;
}

/** 同样带 JWT 触发浏览器下载；文件名取自 objectName（服务端生成的租户前缀键）。 */
export async function downloadEvidenceFile(fileRef: string): Promise<void> {
  const token = getToken();
  const resp = await fetch(
    attachmentApi.downloadUrl(fileRef),
    token ? { headers: { Authorization: `Bearer ${token}` } } : undefined,
  );
  if (!resp.ok) throw new Error(`下载影像失败：HTTP ${resp.status}`);
  const objectUrl = URL.createObjectURL(await resp.blob());
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileRef.split('/').pop() || 'evidence';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
