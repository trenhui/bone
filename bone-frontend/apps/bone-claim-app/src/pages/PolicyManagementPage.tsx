import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  DatePicker,
  Descriptions,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import {
  DownloadOutlined,
  EditOutlined,
  EyeOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  PlusOutlined,
  SettingOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { AuthButton, ListReport, PageScaffold } from '@bone/ui';
import { useClaimQuery } from '../hooks/useClaimQuery';
import { useConfirmAction } from '../hooks/useConfirmAction';
import { useSavedViews } from '../hooks/useSavedViews';
import { useConfirmDiscard } from '../hooks/useConfirmDiscard';
import { PERMISSIONS } from '../constants/permissions';
import { formatMoney } from '../services/money';
import { ERROR_CODES } from '../constants/errorCodes';
import { resolveErrorCode, resolveErrorMessage } from '@bone/shared-utils';
import { ClaimQueryBar } from '../components/ClaimQueryBar';
import { PolicyNoLink } from '../components/PolicyNoLink';
import { parsePolicyNoFromSearch } from '../workbench/policyDeepLinks';
import { isStandalonePath } from '../workbench/sclaimRoutes';
import { InsurerSelect } from '../components/InsurerSelect';
import { BatchImportModal, type ImportColumn } from '../components/BatchImportModal';
import { FORM_VALIDATION_MESSAGE, isFormValidationError } from '../utils/formError';
import { csvFilename, downloadBlob } from '../utils/downloadBlob';
import { dateRangeFilters, filtersToDateRange, policyFilterParams } from '../utils/policyFilters';
import {
  POLICY_CONFIG_STATUS_META,
  claimConfigApi,
  parseInsuredSnapshot,
  policyTypeLabel,
  toTotal,
  type CreatePolicyReq,
  type PolicyConfigStatus,
  type PolicyDetail,
  type PolicyLiabilityNode,
  type PolicyInsuredRosterRow,
  type PolicyQuotaAccountRow,
  type PolicyView,
} from '../services/claimConfigApi';

/**
 * 保单管理（配置面）。
 *
 * <p><b>为什么单独一页而不是塞进「理赔申请」</b>：保单是<b>配置</b>（影响所有未来赔案的口径），
 * 赔案是<b>业务数据</b>。参考实现 pk-tpa-saas 也是分开的两层（团险保单列表 / 保单规则配置），
 * 本页对齐该信息架构。
 *
 * <p><b>被保人清单存真实证件号</b>：本页展示的是加星后的证件号（与额度账户的
 * {@code insured_id_hash} 同一口径），库里不落明文证件——页面因此也拿不到、也不需要明文。
 */
/** 保单批量导入列定义（模板表头用英文键，避免中文编码坑）。 */
const policyImportColumns: ImportColumn[] = [
  { key: 'policyNo', label: '保单号', required: true, example: 'POL-2026-0001' },
  { key: 'insurerPolicyNo', label: '保司保单号', example: 'INS-POL-2026-0001' },
  { key: 'policyName', label: '保单名称', example: '2026团体门诊险' },
  { key: 'insurerName', label: '保险公司', example: '某保险公司' },
  { key: 'branchName', label: '保险分公司', example: '华东分公司' },
  { key: 'insureName', label: '投保公司', example: '某科技有限公司' },
  { key: 'bizIdentityCode', label: '业务主体码', example: 'BIZ-001' },
  { key: 'productType', label: '产品类型', example: 'OUTPATIENT' },
  { key: 'policyType', label: '保单类型(GROUP/INDIVIDUAL,空为团体)', example: 'GROUP' },
  { key: 'effectiveStart', label: '生效起(ISO时间)', required: true, example: '2026-01-01T00:00:00.000Z' },
  { key: 'effectiveEnd', label: '生效止(ISO时间)', required: true, example: '2026-12-31T23:59:59.000Z' },
  { key: 'waitingPeriod', label: '等待期(天)', example: '0' },
  { key: 'policyVersion', label: '保单版本', example: 'v1' },
  { key: 'insuredHashes', label: '被保人假名ID(逗号分隔)', example: 'hash-001,hash-002' },
];

function buildPolicyRequest(row: Record<string, string>): CreatePolicyReq | null {
  const insured = parseInsuredHashes(row.insuredHashes);
  return {
    policyNo: row.policyNo.trim(),
    insurerPolicyNo: row.insurerPolicyNo?.trim() || undefined,
    policyName: row.policyName?.trim() || undefined,
    insurerName: row.insurerName?.trim() || undefined,
    branchName: row.branchName?.trim() || undefined,
    insureName: row.insureName?.trim() || undefined,
    bizIdentityCode: row.bizIdentityCode?.trim() || undefined,
    productType: row.productType?.trim() || undefined,
    policyType: row.policyType?.trim() || undefined,
    effectiveStart: row.effectiveStart.trim(),
    effectiveEnd: row.effectiveEnd.trim(),
    waitingPeriod: row.waitingPeriod ? Number(row.waitingPeriod) : 0,
    policyVersion: row.policyVersion?.trim() || 'v1',
    insuredSnapshot: insured.length ? JSON.stringify(insured) : undefined,
  };
}

/** 被保人假名 ID 文本 → 数组；手动新建/编辑与批量导入共用同一口径。 */
function parseInsuredHashes(raw: unknown): string[] {
  return String(raw ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
}

function isIndividualPolicy(policyType: unknown): boolean {
  return String(policyType ?? '').trim().toUpperCase() === 'INDIVIDUAL';
}

function validatePolicyRow(row: Record<string, string>): string | null {
  if (!row.policyNo?.trim()) return '保单号不能为空';
  if (!row.effectiveStart?.trim()) return '生效起不能为空';
  if (!row.effectiveEnd?.trim()) return '生效止不能为空';
  // 个人保单单人单账户：多于一人会把责任额度开到不存在的人头上，保存前就拦，
  // 与列表标红口径一致，避免"页面提示了但仍能导进去"。
  if (isIndividualPolicy(row.policyType) && parseInsuredHashes(row.insuredHashes).length > 1) {
    return '个人保单仅允许 1 名被保人';
  }
  return null;
}

export function PolicyManagementPage(): ReactElement {
  const { message } = AntApp.useApp();
  const confirm = useConfirmAction();
  const confirmDiscard = useConfirmDiscard();
  const navigate = useNavigate();
  const [rows, setRows] = useState<PolicyView[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  // 查询状态进 URL（统一查询基座）：筛选可分享、可前进后退，跨页恢复不丢。
  // 保单页既有每页 10 条口径，通过 defaultSize 保留，避免接线改变默认分页大小。
  const {
    query,
    setKeyword,
    setFilter,
    setPage,
    setSize,
    reset: resetQuery,
    applyQueryString,
    currentQueryString,
  } = useClaimQuery(10);
  const savedViews = useSavedViews();
  const { keyword, page, size: pageSize } = query;
  const configStatusRaw = query.filters.configStatus;
  const configStatus = (configStatusRaw || undefined) as PolicyConfigStatus | undefined;
  /** 结构化筛选统一从 URL 派生，API 与导出共用，避免两处参数漂移。 */
  const structuredParams = useMemo(() => policyFilterParams(query.filters), [query.filters]);
  const effectiveStartRange = useMemo(
    () => filtersToDateRange(query.filters, 'effectiveStart', dayjs),
    [query.filters],
  );
  const effectiveEndRange = useMemo(
    () => filtersToDateRange(query.filters, 'effectiveEnd', dayjs),
    [query.filters],
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form] = Form.useForm();
  const [editTarget, setEditTarget] = useState<PolicyView | null>(null);
  const [editForm] = Form.useForm();
  const [importOpen, setImportOpen] = useState(false);
  /** 正在执行启用/停用的保单号（行级 loading，防重复提交）。 */
  const [processingKey, setProcessingKey] = useState('');
  /** 详情抽屉：正在查看的保单号（null 关闭）。 */
  const [detailPolicyNo, setDetailPolicyNo] = useState<string | null>(null);
  /** 详情数据（走 getPolicy 单查接口，含列表不展示的全字段）。 */
  const [detail, setDetail] = useState<PolicyView | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  /** 聚合详情（主体健康度 + 计划→责任树 + 覆盖差异）；加载失败静默降级为基础信息。 */
  const [policyDetail, setPolicyDetail] = useState<PolicyDetail | null>(null);
  /** 聚合详情失败必须可见并可重试，不能静默降级成"只有基础信息"让运营误以为没有配置。 */
  const [detailError, setDetailError] = useState('');
  const [exporting, setExporting] = useState(false);
  /** 保单详情深链参数：新标签页打开 /policy?policyNo=... 时自动展开下方既有详情抽屉。 */
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLinkedPolicyNo = parsePolicyNoFromSearch(searchParams.toString());
  /**
   * 独立页模式：新标签页只展示详情本身（列表/工具条/弹窗都不渲染）。
   * 规范 URL 是干净的 `/sclaim/policy/detail?policyNo=...`（BrowserRouter），
   * 这里按浏览器地址栏 pathname 判定；常规嵌入态仍是 HashRouter 的 `/policy`（返回 false）。
   */
  const isFocusMode = isStandalonePath(window.location.pathname);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await claimConfigApi.listPolicies({
        keyword: keyword.trim() || undefined,
        configStatus,
        ...structuredParams,
        page,
        size: pageSize,
      });
      setRows(res.data?.records ?? []);
      setTotal(toTotal(res.data));
    } catch (err) {
      message.error(resolveErrorMessage(err, '保单列表加载失败'));
    } finally {
      setLoading(false);
    }
  }, [keyword, configStatus, structuredParams, page, pageSize, message]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    // 注意：这里**不能**再调 form.setFieldsValue(...)。
    // Modal 此刻还没打开、Form 还没挂载，antd 的 useForm 实例未连接到任何 Form 元素，
    // setFieldsValue 会**静默失效** ⇒ 弹窗打开是一张空表单（连默认承保期间都没有），
    // 用户点「保存」才在必填校验上炸掉。改为把初值交给 Form 的 initialValues（挂载即生效）。
    setModalOpen(true);
  };

  /** 新建表单初值（Modal 打开时挂载 ⇒ 一次到位；不缓存，避免跨天取到过期承保期间）。 */
  const createInitialValues = {
    waitingPeriod: 0,
    policyVersion: 'v1',
    effectiveStart: dayjs(),
    effectiveEnd: dayjs().add(1, 'year'),
  };

  const submit = async () => {
    setSubmitting(true);
    try {
      const values = await form.validateFields();
      // 被保人是逗号分隔的证件号文本 → 后端要 JSON 数组串
      const insured = parseInsuredHashes(values.insuredHashes);
      if (isIndividualPolicy(values.policyType) && insured.length > 1) {
        message.error('个人保单仅允许 1 名被保人，请调整被保人清单后再保存');
        return;
      }
      await claimConfigApi.createPolicy({
        policyNo: values.policyNo.trim(),
        insurerPolicyNo: values.insurerPolicyNo?.trim() || undefined,
        policyName: values.policyName?.trim(),
        insurerName: values.insurerName?.trim(),
        branchName: values.branchName?.trim(),
        insureName: values.insureName?.trim(),
        policyType: values.policyType,
        bizIdentityCode: values.bizIdentityCode?.trim(),
        productType: values.productType?.trim(),
        effectiveStart: values.effectiveStart.toISOString(),
        effectiveEnd: values.effectiveEnd.toISOString(),
        waitingPeriod: values.waitingPeriod ?? 0,
        policyVersion: values.policyVersion ?? 'v1',
        insuredSnapshot: JSON.stringify(insured),
      });
      message.success('保单已创建（规则开关为「未启用」，需另行启用后才接受报案）');
      setModalOpen(false);
      setPage(1);
      await load();
    } catch (err) {
      if (isFormValidationError(err)) {
        message.error(FORM_VALIDATION_MESSAGE);
      } else {
        // 兜底：任何异常都要有提示，绝不静默（原实现只在有 errorCode 时提示 ⇒ 其余全静默）
        message.error(resolveErrorMessage(err, '保单创建失败'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const toggle = (row: PolicyView, action: 'activate' | 'pause') => {
    const activating = action === 'activate';
    confirm({
      title: activating ? '启用保单责任' : '停用保单责任',
      content: activating
        ? `确认启用保单「${row.policyNo}」？启用后该保单将接受新报案。`
        : `确认停用保单「${row.policyNo}」？停用后该保单将不再接受新报案（存量赔案不受影响）。`,
      okText: activating ? '确认启用' : '确认停用',
      danger: !activating,
      onOk: () => {
        setProcessingKey(row.policyNo);
        const call = activating
          ? claimConfigApi.activatePolicy(row.policyNo)
          : claimConfigApi.pausePolicy(row.policyNo);
        return call
          .then(() => {
            message.success(activating ? '保单责任已启用' : '保单责任已停用');
            return load();
          })
          .catch((err) => {
            message.error(resolveErrorMessage(err, activating ? '启用失败' : '停用失败'));
            throw err;
          })
          .finally(() => setProcessingKey(''));
      },
    });
  };

  const openEdit = (row: PolicyView) => {
    // 同 openCreate：Modal 未打开时 setFieldsValue 会静默失效（Form 还没挂载），
    // 初值改由 Form 的 initialValues 承担，见下方 policyEditInitial。
    setEditTarget(row);
  };

  /**
   * 打开详情抽屉：重新单查一次（列表数据可能已过期，详情要显示当前全量字段）。
   * 入参改为 policyNo 而非整行——深链进来的新标签页没有列表行可兜底。
   */
  const loadPolicyDetail = useCallback(async (policyNo: string) => {
    setDetailError('');
    setPolicyDetail(null);
    try {
      const res = await claimConfigApi.getPolicyDetail(policyNo);
      if (res.code === 200) setPolicyDetail(res.data ?? null);
      else setDetailError(res.message || '聚合详情返回异常');
    } catch (err) {
      setDetailError(resolveErrorMessage(err, '聚合详情加载失败'));
    }
  }, []);

  const openDetail = useCallback(async (policyNo: string, fallback: PolicyView | null = null) => {
    // 详情与 URL 同一真源：打开时写入 `policyNo`（关闭时由 Drawer onClose 删除）。
    // 这样列表行点击、刷新、复制分享、浏览器后退是同一套还原路径，不再只有 PolicyNoLink 写 URL。
    const next = new URLSearchParams(searchParams);
    if (next.get('policyNo') !== policyNo) {
      next.set('policyNo', policyNo);
      setSearchParams(next, { replace: true });
    }
    setDetailPolicyNo(policyNo);
    setDetail(fallback); // 列表行兜底避免闪空白；深链进入时为 null → 显示 Spin
    setDetailLoading(true);
    setPolicyDetail(null); // 换保单时清掉上一单的聚合详情
    setDetailError('');
    try {
      const res = await claimConfigApi.getPolicy(policyNo);
      setDetail(res.data ?? fallback);
    } catch (err) {
      message.error(resolveErrorMessage(err, '保单详情加载失败'));
      setDetailPolicyNo(null);
    } finally {
      setDetailLoading(false);
    }
    // 聚合详情失败不阻断基础信息，但必须把错误暴露出来并提供重试——静默降级会让运营把"接口挂了"读成"没配置"。
    void loadPolicyDetail(policyNo);
  }, [message, loadPolicyDetail, searchParams, setSearchParams]);

  // 深链进入时自动打开详情：详情实现仍只有下方 Drawer 一份，这里只把 URL 参数翻译成打开动作。
  useEffect(() => {
    if (!deepLinkedPolicyNo || detailPolicyNo === deepLinkedPolicyNo) return;
    void openDetail(deepLinkedPolicyNo);
  }, [deepLinkedPolicyNo, detailPolicyNo, openDetail]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await claimConfigApi.exportPolicies({
        keyword: keyword.trim() || undefined,
        configStatus,
        ...structuredParams,
      });
      downloadBlob(blob, csvFilename('policies'));
    } catch (err) {
      message.error(resolveErrorMessage(err, '导出失败'));
    } finally {
      setExporting(false);
    }
  };

  /** 编辑表单初值：按被编辑保单派生，配合 <Form key=...> 在挂载时一次性灌入。 */
  const policyEditInitial = useMemo(
    () =>
      editTarget
        ? {
          policyName: editTarget.policyName,
          insurerPolicyNo: editTarget.insurerPolicyNo ?? '',
          insurerName: editTarget.insurerName,
          branchName: editTarget.branchName,
          insureName: editTarget.insureName,
          policyType: editTarget.policyType || 'GROUP',
          bizIdentityCode: editTarget.bizIdentityCode,
          productType: editTarget.productType,
          waitingPeriod: editTarget.waitingPeriod,
          policyVersion: editTarget.policyVersion,
          effectiveStart: dayjs(editTarget.effectiveStart),
          effectiveEnd: dayjs(editTarget.effectiveEnd),
          insuredHashes: parseInsuredSnapshot(editTarget.insuredSnapshot).join(','),
          // 作业开关（0094）：历史数据可能为空，按 NEED 兜底与后端口径一致
          docClaimApply: editTarget.docClaimApply ?? 'NEED',
          docClaimNotice: editTarget.docClaimNotice ?? 'NEED',
        }
        : undefined,
    [editTarget],
  );

  const submitEdit = async () => {
    if (!editTarget) return;
    setSubmitting(true);
    try {
      const values = await editForm.validateFields();
      const insured = parseInsuredHashes(values.insuredHashes);
      if (isIndividualPolicy(values.policyType) && insured.length > 1) {
        message.error('个人保单仅允许 1 名被保人，请调整被保人清单后再保存');
        return;
      }
      await claimConfigApi.updatePolicy(editTarget.policyNo, {
        // 显式传空串=清空保司号；不传(undefined)=沿用原值（后端按 null 判定，避免普通编辑抹掉存量号）
        insurerPolicyNo: values.insurerPolicyNo?.trim() ?? undefined,
        policyName: values.policyName?.trim(),
        insurerName: values.insurerName?.trim(),
        branchName: values.branchName?.trim(),
        insureName: values.insureName?.trim(),
        policyType: values.policyType,
        bizIdentityCode: values.bizIdentityCode?.trim(),
        productType: values.productType?.trim(),
        effectiveStart: values.effectiveStart.toISOString(),
        effectiveEnd: values.effectiveEnd.toISOString(),
        waitingPeriod: values.waitingPeriod ?? 0,
        policyVersion: values.policyVersion ?? 'v1',
        insuredSnapshot: JSON.stringify(insured),
        docClaimApply: values.docClaimApply,
        docClaimNotice: values.docClaimNotice,
        version: editTarget.version,
      });
      message.success('保单已更新');
      setEditTarget(null);
      await load();
    } catch (err) {
      if (isFormValidationError(err)) {
        message.error(FORM_VALIDATION_MESSAGE);
        return;
      }
      const code = resolveErrorCode(err);
      if (code === ERROR_CODES.CONCURRENT_CONFLICT) {
        // 乐观锁冲突：编辑期间被他人改过。关闭弹窗并刷新，提示用户重新打开编辑。
        setEditTarget(null);
        await load();
        message.warning('该保单已被其他人修改，请重新打开编辑并保存');
      } else {
        // 兜底：启用中改承保期间等业务错误走这里；未知异常也必须有提示，绝不静默。
        message.error(resolveErrorMessage(err, '保单更新失败'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Tabs 只挂载当前 TabPane：把错误 Alert 放在 Tabs 内部会让默认"基础信息"页看不到失败，
  // 运营会误以为没有配置。错误与重试必须放在抽屉顶层。
  const aggregateFallback = <Spin size="small" />;
  const detailErrorAlert = detailError ? (
    <Alert
      type="error"
      showIcon
      message="聚合详情加载失败"
      description={detailError}
      action={
        <Button size="small" onClick={() => void loadPolicyDetail(detailPolicyNo ?? '')}>
          重试
        </Button>
      }
      style={{ marginBottom: 12 }}
    />
  ) : null;

  return (
    <div>
      {!isFocusMode && (<>
        <PageScaffold
          title="保单管理"
          subtitle="维护保单的承保期间、规则开关与被保人清单。规则启用后，该保单方可接受新报案。"
          actions={(
            <>
              <AuthButton
                code={PERMISSIONS.POLICY_READ}
                icon={<DownloadOutlined />}
                loading={exporting}
                onClick={() => void exportCsv()}
              >
              导出 CSV
              </AuthButton>
              {/* 决策图编排是 hidden 路由（不占 IAM 菜单），从配置面下钻进入，避免功能不可达 */}
              <AuthButton
                code={PERMISSIONS.POLICY_READ}
                icon={<SettingOutlined />}
                onClick={() => navigate('/decision-graph')}
              >
              决策图编排
              </AuthButton>
              <AuthButton
                code={PERMISSIONS.POLICY_WRITE}
                type="primary"
                icon={<PlusOutlined />}
                onClick={openCreate}
              >
              新建保单
              </AuthButton>
              <AuthButton
                code={PERMISSIONS.POLICY_WRITE}
                icon={<UploadOutlined />}
                onClick={() => setImportOpen(true)}
              >
              批量导入
              </AuthButton>
            </>
          )}
        >
          <Card>
            <Space style={{ marginBottom: 16 }} wrap>
              <ClaimQueryBar
                keyword={keyword}
                onKeyword={setKeyword}
                onRefresh={() => void load()}
                placeholder="保单号 / 保司保单号 / 名称"
                views={savedViews.views}
                onApplyView={(view) => applyQueryString(view.queryString)}
                onSaveView={(name) => savedViews.save(name, currentQueryString())}
                onRemoveView={savedViews.remove}
                onTogglePin={savedViews.togglePin}
                actions={
                  <Select
                    placeholder="规则开关"
                    allowClear
                    style={{ width: 160 }}
                    value={configStatus}
                    onChange={(v) => setFilter('configStatus', v ?? '')}
                    options={Object.entries(POLICY_CONFIG_STATUS_META).map(([value, meta]) => ({
                      value,
                      label: meta.label,
                    }))}
                  />
                }
              />
            </Space>

            {/* 结构化筛选对齐 TPA 团险保单列表：精确单号 + 模糊公司 + 日期区间，全部进 URL 可分享可重放。 */}
            <Space wrap size={8} style={{ marginBottom: 16 }}>
              <Input
                allowClear
                aria-label="平台保单号（精确）"
                placeholder="平台保单号（精确）"
                style={{ width: 180 }}
                value={query.filters.policyNo ?? ''}
                onChange={(e) => setFilter('policyNo', e.target.value)}
              />
              <Input
                allowClear
                aria-label="保司保单号（精确）"
                placeholder="保司保单号（精确）"
                style={{ width: 180 }}
                value={query.filters.insurerPolicyNo ?? ''}
                onChange={(e) => setFilter('insurerPolicyNo', e.target.value)}
              />
              <Input
                allowClear
                aria-label="保险公司"
                placeholder="保险公司"
                style={{ width: 170 }}
                value={query.filters.insuranceName ?? ''}
                onChange={(e) => setFilter('insuranceName', e.target.value)}
              />
              <Input
                allowClear
                aria-label="投保公司"
                placeholder="投保公司"
                style={{ width: 170 }}
                value={query.filters.insureName ?? ''}
                onChange={(e) => setFilter('insureName', e.target.value)}
              />
              <DatePicker.RangePicker
                aria-label="生效起区间"
                placeholder={['生效起从', '生效起到']}
                style={{ width: 240 }}
                value={effectiveStartRange}
                onChange={(range) => {
                  for (const [key, value] of dateRangeFilters('effectiveStart', range)) {
                    setFilter(key, value);
                  }
                }}
              />
              <DatePicker.RangePicker
                aria-label="生效止区间"
                placeholder={['生效止从', '生效止到']}
                style={{ width: 240 }}
                value={effectiveEndRange}
                onChange={(range) => {
                  for (const [key, value] of dateRangeFilters('effectiveEnd', range)) {
                    setFilter(key, value);
                  }
                }}
              />
            </Space>

            <ListReport<PolicyView>
              ariaLabel="保单列表"
              rowKey="policyNo"
              loading={loading}
              rows={rows}
              // 行打开：详情抽屉与 URL 的 `policyNo` 参数互为一体（刷新/分享可还原）。
              onRowOpen={(r) => void openDetail(r.policyNo, r)}
              pagination={{
                page,
                size: pageSize,
                total,
                onChange: (p, s) => {
                  setPage(p ?? 1);
                  setSize(s ?? 10);
                },
              }}
              // 空态要给下一步动作，不能只显示 antd 默认「暂无数据」：
              // 结构化筛选字段多，用户很容易把时间区间或精确单号填错而以为系统没数据。
              empty={{
                title: '当前筛选条件下没有保单',
                action: (
                  <Button size="small" onClick={resetQuery}>
                  清除筛选
                  </Button>
                ),
              }}
              columns={[
                {
                  title: '保单号',
                  dataIndex: 'policyNo',
                  width: 160,
                  fixed: 'left',
                  render: (v: string, r: PolicyView) => (
                    <PolicyNoLink policyNo={v ?? r.policyNo} testId={`policy-no-link-${r.policyNo}`} />
                  ),
                },
                {
                  title: '保司保单号',
                  dataIndex: 'insurerPolicyNo',
                  width: 170,
                  ellipsis: true,
                  render: (v: string) => v || '—',
                },
                {
                  title: '保单名称',
                  dataIndex: 'policyName',
                  width: 200,
                  ellipsis: true,
                  render: (v: string, r: PolicyView) => (
                    <Space size={4} wrap>
                      <Typography.Text ellipsis={{ tooltip: v }}>{v || '—'}</Typography.Text>
                      {/* stale 是后端已算好的"上游快照过期"事实：列表可见，避免只进导出 CSV */}
                      {r.stale && <Tag color="red">快照过期</Tag>}
                    </Space>
                  ),
                },
                {
                  title: '保单类型',
                  dataIndex: 'policyType',
                  width: 90,
                  render: (v: string) => {
                    const meta = policyTypeLabel(v);
                    return <Tag color={meta.color}>{meta.label}</Tag>;
                  },
                },
                { title: '保险公司', dataIndex: 'insurerName', width: 140, ellipsis: true },
                { title: '分公司', dataIndex: 'branchName', width: 140, ellipsis: true },
                { title: '投保公司', dataIndex: 'insureName', width: 160, ellipsis: true },
                {
                  title: '承保期间',
                  width: 200,
                  render: (_, r) =>
                    `${dayjs(r.effectiveStart).format('YYYY-MM-DD')} ~ ${dayjs(r.effectiveEnd).format('YYYY-MM-DD')}`,
                },
                {
                  title: '等待期',
                  dataIndex: 'waitingPeriod',
                  width: 90,
                  render: (v: number) => (v > 0 ? `${v} 天` : '无'),
                },
                {
                  title: '被保人',
                  width: 240,
                  render: (_, r) => {
                    const list = parseInsuredSnapshot(r.insuredSnapshot);
                    // 个人保单 = 单人单账户：多于一人只可能是保单类型标错或名单串单，
                    // 后果是责任额度池开到不存在的人头上。列表上直接标红，别等到发布责任才被后端拦。
                    const individual = (r.policyType || 'GROUP') === 'INDIVIDUAL';
                    const mismatch = individual && list.length > 1;
                    if (list.length === 0) {
                      return <Typography.Text type="secondary">未录入</Typography.Text>;
                    }
                    return (
                      <Typography.Text
                        type={mismatch ? 'danger' : undefined}
                        ellipsis={{ tooltip: mismatch ? `${list.join('、')}（个人保单应为 1 人）` : list.join('、') }}
                      >
                        {list.length} 人（{list[0]}
                        {list.length > 1 ? ' 等' : ''}）
                        {mismatch ? ' · 个人保单应仅 1 人' : ''}
                      </Typography.Text>
                    );
                  },
                },
                {
                  title: '规则开关',
                  dataIndex: 'configStatus',
                  width: 110,
                  render: (v: PolicyConfigStatus) => {
                    const meta = POLICY_CONFIG_STATUS_META[v] ?? {
                      color: 'default',
                      label: v,
                    };
                    return <Tag color={meta.color}>{meta.label}</Tag>;
                  },
                },
                {
                  title: '操作',
                  width: 220,
                  fixed: 'right',
                  render: (_, r) => (
                  // 行本身可点（进详情）；操作区拦掉冒泡，避免「点启用」顺带打开详情抽屉。
                    <Space size={4} onClick={(event) => event.stopPropagation()}>
                      <AuthButton
                        code={PERMISSIONS.POLICY_READ}
                        type="link"
                        size="small"
                        icon={<EyeOutlined />}
                        onClick={() => void openDetail(r.policyNo, r)}
                      >
                    详情
                      </AuthButton>
                      {/* 层级下钻：保单 → 计划配置（配置面第一层：计划 → 险种 → 责任 → 额度）。
                      计划/险种/责任强依附保单（0093 已撤下其独立菜单），「配置」按钮是
                      唯一入口：这里把保单上下文带进去，后续层级在各自页面内逐级下钻
                      （/plan 计划行「责任配置」→ /liability?policyNo=&planId=）。 */}
                      <AuthButton
                        code={PERMISSIONS.POLICY_READ}
                        type="link"
                        size="small"
                        icon={<SettingOutlined />}
                        onClick={() => navigate(`/plan?policyNo=${encodeURIComponent(r.policyNo)}`)}
                      >
                    配置
                      </AuthButton>
                      <AuthButton
                        code={PERMISSIONS.POLICY_WRITE}
                        type="link"
                        size="small"
                        icon={<EditOutlined />}
                        onClick={() => openEdit(r)}
                      >
                    编辑
                      </AuthButton>
                      <AuthButton
                        code={PERMISSIONS.POLICY_WRITE}
                        type="link"
                        size="small"
                        icon={<PlayCircleOutlined />}
                        disabled={r.configStatus === 'ACTIVE'}
                        loading={processingKey === r.policyNo}
                        onClick={() => toggle(r, 'activate')}
                      >
                    启用
                      </AuthButton>
                      <AuthButton
                        code={PERMISSIONS.POLICY_WRITE}
                        type="link"
                        size="small"
                        danger
                        icon={<PauseCircleOutlined />}
                        disabled={r.configStatus === 'PAUSE'}
                        loading={processingKey === r.policyNo}
                        onClick={() => toggle(r, 'pause')}
                      >
                    停用
                      </AuthButton>
                    </Space>
                  ),
                },
              ]}
            />
          </Card>
        </PageScaffold>

        <Modal
          title="新建保单"
          open={modalOpen}
          onCancel={() => setModalOpen(false)}
          onOk={() => void submit()}
          confirmLoading={submitting}
          okText="创建"
          width={720}
          destroyOnHidden
        >
          <Form
            key="policy-create"
            form={form}
            layout="vertical"
            preserve={false}
            initialValues={createInitialValues}
          >
            <Space size="middle" wrap style={{ width: '100%' }}>
              <Form.Item
                name="policyNo"
                label="保单号"
                rules={[{ required: true, message: '保单号不能为空' }]}
                style={{ width: 220 }}
              >
                <Input placeholder="如 POL-2026-0001" />
              </Form.Item>
              <Form.Item
                name="insurerPolicyNo"
                label="保司保单号"
                style={{ width: 220 }}
                tooltip="保司自己的保单号（§16-2 双保单号）。保司来单/对账只认这个号；平台号（上面的保单号）不可变、作内部主键。可空。"
              >
                <Input placeholder="选填，如 INS-POL-2026-0001" maxLength={64} />
              </Form.Item>
              <Form.Item name="policyName" label="保单名称" style={{ width: 260 }}>
                <Input placeholder="选填" />
              </Form.Item>
              <Form.Item name="policyVersion" label="保单版本" style={{ width: 140 }}>
                <Input placeholder="v1" />
              </Form.Item>
            </Space>
            <Space size="middle" wrap style={{ width: '100%' }}>
              <Form.Item
                name="bizIdentityCode"
                label="承保主体（保险公司）"
                style={{ width: 260 }}
                tooltip="从受控承保主体中选择；保单通过业务主体码引用，避免同一家保司写成多种名称导致映射分裂"
              >
                <InsurerSelect
                  style={{ width: '100%' }}
                  onChange={(_code, name) => form.setFieldsValue({ insurerName: name })}
                />
              </Form.Item>
              <Form.Item name="insurerName" hidden>
                <Input />
              </Form.Item>
              <Form.Item name="branchName" label="保险分公司" style={{ width: 220 }}>
                <Input placeholder="选填" />
              </Form.Item>
              <Form.Item name="insureName" label="投保公司" style={{ width: 220 }}>
                <Input placeholder="选填" />
              </Form.Item>
            </Space>
            <Space size="middle" wrap style={{ width: '100%' }}>

              <Form.Item
                name="policyType"
                label="保单类型"
                style={{ width: 220 }}
                initialValue="GROUP"
                tooltip="团体：企业/机构投保，多名被保人共享责任与额度池；个人：自然人投保，单人单账户"
              >
                <Radio.Group
                  options={[
                    { label: '团体', value: 'GROUP' },
                    { label: '个人', value: 'INDIVIDUAL' },
                  ]}
                />
              </Form.Item>
              <Form.Item name="productType" label="产品类型" style={{ width: 220 }}>
                <Input placeholder="如 OUTPATIENT" />
              </Form.Item>
              <Form.Item
                name="waitingPeriod"
                label="等待期（天）"
                style={{ width: 180 }}
                rules={[{ type: 'number', min: 0, message: '等待期不能为负' }]}
              >
                <InputNumber min={0} style={{ width: 160 }} />
              </Form.Item>
            </Space>
            <Space size="middle" wrap style={{ width: '100%' }}>
              <Form.Item
                name="effectiveStart"
                label="生效起"
                rules={[{ required: true, message: '生效起不能为空' }]}
                style={{ width: 220 }}
              >
                <DatePicker style={{ width: 200 }} />
              </Form.Item>
              <Form.Item
                name="effectiveEnd"
                label="生效止"
                rules={[{ required: true, message: '生效止不能为空' }]}
                style={{ width: 220 }}
              >
                <DatePicker style={{ width: 200 }} />
              </Form.Item>
            </Space>
            <Form.Item
              name="insuredHashes"
              label="被保人证件号"
              tooltip="填真实证件号（与额度账户的 insured_id_hash 同口径）；库里存真实值，展示时加星"
              extra="多个用逗号分隔。留空表示该保单暂未录入被保人，此时任何报案都会被「被保人不匹配」拒收。"
            >
              <Input placeholder="如 110101199001011234,e2e-insured-hash-0002" />
            </Form.Item>
          </Form>
        </Modal>

        <Modal
          title={editTarget ? `编辑保单（${editTarget.policyNo}）` : '编辑保单'}
          open={editTarget !== null}
          onCancel={async () => {
          // antd 表单弹窗关闭即丢弃草稿；脏检查是最后一道防误关闸门（数据真源仍在服务端）。
            if (editForm.isFieldsTouched() && !(await confirmDiscard({
              title: '放弃保单修改？',
              content: '编辑中的承保期间、保司号、额度等字段尚未保存，关闭后不可恢复。',
            }))) return;
            setEditTarget(null);
          }}
          onOk={() => void submitEdit()}
          confirmLoading={submitting}
          okText="保存"
          width={720}
          destroyOnHidden
        >
          <Form
            key={editTarget?.policyNo ?? 'policy-edit-none'}
            form={editForm}
            layout="vertical"
            preserve={false}
            initialValues={policyEditInitial}
          >
            <Space size="middle" wrap style={{ width: '100%' }}>
              <Form.Item name="policyName" label="保单名称" style={{ width: 260 }}>
                <Input placeholder="选填" />
              </Form.Item>
              <Form.Item
                name="insurerPolicyNo"
                label="保司保单号"
                style={{ width: 220 }}
                tooltip="保司自己的保单号（§16-2）。清空后保存=显式删除该号；不动=沿用原值。"
              >
                <Input placeholder="选填，如 INS-POL-2026-0001" maxLength={64} />
              </Form.Item>
              <Form.Item name="policyVersion" label="保单版本" style={{ width: 140 }}>
                <Input placeholder="v1" />
              </Form.Item>
            </Space>
            <Space size="middle" wrap style={{ width: '100%' }}>
              <Form.Item
                name="bizIdentityCode"
                label="承保主体（保险公司）"
                style={{ width: 260 }}
                tooltip="从受控承保主体中选择；保单通过业务主体码引用，避免同一家保司写成多种名称导致映射分裂"
              >
                <InsurerSelect
                  style={{ width: '100%' }}
                  // 编辑弹窗绑定 editForm；用新建弹窗的 form 实例会静默不更新隐藏的 insurerName。
                  onChange={(_code, name) => editForm.setFieldsValue({ insurerName: name })}
                />
              </Form.Item>
              <Form.Item name="insurerName" hidden>
                <Input />
              </Form.Item>
              <Form.Item name="branchName" label="保险分公司" style={{ width: 220 }}>
                <Input placeholder="选填" />
              </Form.Item>
              <Form.Item name="insureName" label="投保公司" style={{ width: 220 }}>
                <Input placeholder="选填" />
              </Form.Item>
            </Space>
            <Space size="middle" wrap style={{ width: '100%' }}>

              <Form.Item
                name="policyType"
                label="保单类型"
                style={{ width: 220 }}
                initialValue="GROUP"
                tooltip="团体：企业/机构投保，多名被保人共享责任与额度池；个人：自然人投保，单人单账户"
              >
                <Radio.Group
                  options={[
                    { label: '团体', value: 'GROUP' },
                    { label: '个人', value: 'INDIVIDUAL' },
                  ]}
                />
              </Form.Item>
              <Form.Item name="productType" label="产品类型" style={{ width: 220 }}>
                <Input placeholder="如 OUTPATIENT" />
              </Form.Item>
              <Form.Item
                name="waitingPeriod"
                label="等待期（天）"
                style={{ width: 180 }}
                rules={[{ type: 'number', min: 0, message: '等待期不能为负' }]}
              >
                <InputNumber min={0} style={{ width: 160 }} />
              </Form.Item>
            </Space>
            <Space size="middle" wrap style={{ width: '100%' }}>
              <Form.Item
                name="effectiveStart"
                label="生效起"
                rules={[{ required: true, message: '生效起不能为空' }]}
                style={{ width: 220 }}
              >
                <DatePicker style={{ width: 200 }} disabled={editTarget?.configStatus === 'ACTIVE'} />
              </Form.Item>
              <Form.Item
                name="effectiveEnd"
                label="生效止"
                rules={[{ required: true, message: '生效止不能为空' }]}
                style={{ width: 220 }}
              >
                <DatePicker
                  style={{ width: 200 }}
                  disabled={editTarget?.configStatus === 'ACTIVE'}
                />
              </Form.Item>
            </Space>
            <Space size="middle" wrap style={{ width: '100%' }}>
              <Form.Item
                name="docClaimApply"
                label="理赔申请书"
                tooltip="作业开关：是否为该保单的赔案自动生成「理赔申请书」单证（部分线上自助理赔渠道无需申请书）"
                style={{ width: 220 }}
              >
                <Select
                  options={[
                    { value: 'NEED', label: '需生成（NEED）' },
                    { value: 'NOT_NEED', label: '无需生成（NOT_NEED）' },
                  ]}
                />
              </Form.Item>
              <Form.Item
                name="docClaimNotice"
                label="理赔通知单"
                tooltip="作业开关：是否为该保单的赔案自动生成「理赔通知单」单证"
                style={{ width: 220 }}
              >
                <Select
                  options={[
                    { value: 'NEED', label: '需生成（NEED）' },
                    { value: 'NOT_NEED', label: '无需生成（NOT_NEED）' },
                  ]}
                />
              </Form.Item>
            </Space>
            <Form.Item
              name="insuredHashes"
              label="被保人证件号"
              tooltip="填真实证件号（与额度账户的 insured_id_hash 同口径）；库里存真实值，展示时加星"
              extra="多个用逗号分隔。留空表示该保单暂未录入被保人，此时任何报案都会被「被保人不匹配」拒收。"
            >
              <Input placeholder="如 110101199001011234,e2e-insured-hash-0002" />
            </Form.Item>
            {editTarget?.configStatus === 'ACTIVE' && (
              <Typography.Paragraph type="warning">
              保单当前为「启用中」，承保期间已锁定，如需修改生效起止请先停用。
              </Typography.Paragraph>
            )}
          </Form>
        </Modal>
      </>)}

      <Drawer
        title={detailPolicyNo ? `保单详情（${detailPolicyNo}）` : '保单详情'}
        open={detailPolicyNo !== null}
        onClose={() => {
          setDetailPolicyNo(null);
          // 关闭抽屉后清掉 URL 参数，避免刷新又弹出来；已复制出去的分享链接仍然有效。
          if (deepLinkedPolicyNo) {
            const next = new URLSearchParams(searchParams);
            next.delete('policyNo');
            setSearchParams(next, { replace: true });
          }
        }}
        width={isFocusMode ? '100%' : 860}
        getContainer={isFocusMode ? () => document.getElementById('subapp-viewport') ?? document.body : undefined}
        mask={!isFocusMode}
        closable={!isFocusMode}
        rootClassName={isFocusMode ? 'policy-focus-drawer' : undefined}
      >
        {detailLoading && !detail ? (
          <Spin />
        ) : (
          detail && (
            <>
              {detailErrorAlert}
              <Tabs
                defaultActiveKey="basic"
                items={[
                  {
                    key: 'basic',
                    label: '基础信息',
                    children: (
                      <Descriptions column={1} size="small" bordered>
                        <Descriptions.Item label="保单号">{detail.policyNo}</Descriptions.Item>
                        <Descriptions.Item label="保司保单号">
                          {detail.insurerPolicyNo || '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="保单名称">
                          {detail.policyName || '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="规则开关">
                          <Tag
                            color={POLICY_CONFIG_STATUS_META[detail.configStatus]?.color ?? 'default'}
                          >
                            {POLICY_CONFIG_STATUS_META[detail.configStatus]?.label ??
                            detail.configStatus}
                          </Tag>
                        </Descriptions.Item>
                        <Descriptions.Item label="上游快照">
                          {detail.stale ? (
                            <Tag color="red">已过期·拒绝新报案</Tag>
                          ) : (
                            <Tag color="green">有效</Tag>
                          )}
                        </Descriptions.Item>
                        <Descriptions.Item label="保险公司">
                          {detail.insurerName || '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="保险分公司">
                          {detail.branchName || '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="投保公司">
                          {detail.insureName || '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="业务主体码">
                          {detail.bizIdentityCode || '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="产品类型">
                          {detail.productType || '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="保单类型">
                          {(() => {
                            const meta = policyTypeLabel(detail.policyType);
                            return <Tag color={meta.color}>{meta.label}</Tag>;
                          })()}
                        </Descriptions.Item>
                        <Descriptions.Item label="承保期间">
                          {dayjs(detail.effectiveStart).format('YYYY-MM-DD HH:mm')} ~{' '}
                          {dayjs(detail.effectiveEnd).format('YYYY-MM-DD HH:mm')}
                        </Descriptions.Item>
                        <Descriptions.Item label="等待期">
                          {detail.waitingPeriod > 0 ? `${detail.waitingPeriod} 天` : '无'}
                        </Descriptions.Item>
                        {/* 作业开关原先只在编辑弹窗可见：列表页看不到"为什么这单没生成申请书" */}
                        <Descriptions.Item label="理赔申请书">
                          {(detail.docClaimApply ?? 'NEED') === 'NEED' ? '需生成' : '无需生成'}
                        </Descriptions.Item>
                        <Descriptions.Item label="理赔通知书">
                          {(detail.docClaimNotice ?? 'NEED') === 'NEED' ? '需生成' : '无需生成'}
                        </Descriptions.Item>
                        <Descriptions.Item label="保单版本">
                          {detail.policyVersion || '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="更新时间">
                          {detail.updatedAt
                            ? dayjs(detail.updatedAt).format('YYYY-MM-DD HH:mm:ss')
                            : '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="创建时间">
                          {detail.createdAt
                            ? dayjs(detail.createdAt).format('YYYY-MM-DD HH:mm:ss')
                            : '—'}
                        </Descriptions.Item>
                        <Descriptions.Item label="被保人清单（证件号，已加星）">
                          {parseInsuredSnapshot(detail.insuredSnapshot).length ? (
                            <Typography.Paragraph style={{ marginBottom: 0 }} copyable>
                              {parseInsuredSnapshot(detail.insuredSnapshot).join(',')}
                            </Typography.Paragraph>
                          ) : (
                            '未录入'
                          )}
                        </Descriptions.Item>
                      </Descriptions>
                    ),
                  },
                  {
                    key: 'health',
                    label: '主体映射健康度',
                    children: policyDetail ? (
                      policyDetail.insurerHealth.length === 0 ? (
                        <Typography.Text type="secondary">
                        该保单未挂业务主体（存量保单），无映射健康度。
                        </Typography.Text>
                      ) : (
                        <Table
                          aria-label="承保主体映射健康度"
                          rowKey="domain"
                          size="small"
                          pagination={false}
                          dataSource={policyDetail.insurerHealth}
                          columns={[
                            {
                              title: '主数据域',
                              dataIndex: 'domain',
                              width: 140,
                            },
                            {
                              title: '标准目录总数',
                              dataIndex: 'catalogTotal',
                              width: 120,
                            },
                            {
                              title: '已映射标准码',
                              dataIndex: 'mappedStandardCodes',
                              width: 120,
                            },
                            {
                              title: '覆盖率',
                              dataIndex: 'coverage',
                              width: 100,
                              render: (v: number) =>
                                v < 0 ? '—' : `${(v * 100).toFixed(1)}%`,
                            },
                            {
                              title: '未处理未命中',
                              dataIndex: 'openMissCount',
                              width: 120,
                              render: (v: number) => (
                                <span style={{ color: v > 0 ? '#cf1322' : undefined }}>{v}</span>
                              ),
                            },
                            {
                              title: '近7天新未命中',
                              dataIndex: 'recentMissCount',
                              width: 130,
                            },
                          ]}
                        />
                      )
                    ) : (
                      aggregateFallback
                    ),
                  },
                  {
                    key: 'liabilities',
                    label: '责任全貌',
                    children: policyDetail ? (
                      policyDetail.plans.length === 0 ? (
                        <Typography.Text type="secondary">该保单尚未配置计划与责任。</Typography.Text>
                      ) : (
                        <Space direction="vertical" style={{ width: '100%' }} size={12}>
                          {policyDetail.plans.map((plan) => (
                            <Card
                              key={plan.planId}
                              size="small"
                              title={`${plan.planName}（${plan.planCode}）`}
                            >
                              <Table
                                aria-label="计划责任列表"
                                rowKey="liabilityUuid"
                                size="small"
                                pagination={false}
                                dataSource={plan.liabilities}
                                columns={[
                                  { title: '责任码', dataIndex: 'liabilityCode', width: 90 },
                                  {
                                    title: '类型',
                                    dataIndex: 'liabilityType',
                                    width: 140,
                                  },
                                  {
                                    title: '赔付比例',
                                    dataIndex: 'payPercent',
                                    width: 90,
                                    render: (v: number) => `${v}%`,
                                  },
                                  {
                                    title: '责任额度',
                                    dataIndex: 'liabilityLimit',
                                    width: 130,
                                    // 0 在后端语义是"不封顶"，不能显示成 ¥0.00（会被读成零额度）。
                                    render: (v: number) =>
                                      v > 0 ? formatMoney(v) : '不限（0）',
                                  },
                                  {
                                    title: '适用名单',
                                    ellipsis: true,
                                    render: (_: unknown, r) => {
                                      const parts: string[] = [];
                                      if (r.limitHospitalCodes)
                                        parts.push(`医院:${r.limitHospitalCodes}`);
                                      if (r.limitDiagnosisCodes)
                                        parts.push(`病种:${r.limitDiagnosisCodes}`);
                                      return parts.length ? parts.join('；') : '不限定';
                                    },
                                  },
                                  {
                                    title: '费用规则',
                                    dataIndex: 'feeRules',
                                    width: 280,
                                    // 只显示"N 条"会让运营必须跳到责任配置页才能判断比例/限额，
                                    // 这里直接展示已聚合的明细，与 TPA 规则页的信息密度对齐。
                                    render: (rules: PolicyLiabilityNode['feeRules'] | undefined) =>
                                      rules?.length ? (
                                        <Space direction="vertical" size={2}>
                                          {rules.map((rule, index) => (
                                            <Typography.Text key={`${rule.feeCode}-${index}`} style={{ fontSize: 12 }}>
                                              {rule.feeName || rule.feeCode} · {rule.payPercent}% ·{' '}
                                              {rule.limitAmount > 0
                                                ? formatMoney(rule.limitAmount)
                                                : '不限'}
                                              {rule.socialOnly ? ' · 仅社保内' : ''}
                                            </Typography.Text>
                                          ))}
                                        </Space>
                                      ) : (
                                        '—'
                                      ),
                                  },
                                  {
                                    title: '主体覆盖差异',
                                    dataIndex: 'overrides',
                                    render: (
                                      rows: {
                                      overrideField: string;
                                      overrideValue: string;
                                      status: string;
                                    }[],
                                    ) =>
                                      rows?.length
                                        ? rows.map((o) => (
                                          <Tag
                                            key={o.overrideField}
                                            color={o.status === 'ACTIVE' ? 'green' : 'orange'}
                                            title={`${o.overrideField}=${o.overrideValue || '空'}`}
                                          >
                                            {o.overrideField}
                                            {o.status === 'ACTIVE' ? '·生效' : '·未发布'}
                                          </Tag>
                                        ))
                                        : '—',
                                  },
                                  {
                                    title: '状态',
                                    dataIndex: 'status',
                                    width: 90,
                                    render: (s: string) =>
                                      s === 'ACTIVE' ? (
                                        <Tag color="green">{s}</Tag>
                                      ) : (
                                        <Tag>{s}</Tag>
                                      ),
                                  },
                                ]}
                              />
                            </Card>
                          ))}
                        </Space>
                      )
                    ) : (
                      aggregateFallback
                    ),
                  },
                  {
                    key: 'insured',
                    label: '适用名单',
                    children: policyDetail ? (
                      policyDetail.insuredRoster.length === 0 ? (
                        <Typography.Text type="secondary">
                        该保单尚未录入被保人清单（证件号）。
                        </Typography.Text>
                      ) : (
                        <>
                          <Typography.Paragraph type="secondary" style={{ marginBottom: 8 }}>
                          名单来自保单快照，证件号已加星展示；额度为该被保人名下账户汇总。
                          </Typography.Paragraph>
                          <Table
                            aria-label="被保人名单"
                            rowKey={(r: PolicyInsuredRosterRow) => r.insuredIdHash}
                            size="small"
                            pagination={false}
                            dataSource={policyDetail.insuredRoster}
                            columns={[
                              { title: '证件号', dataIndex: 'insuredIdHash', ellipsis: true },
                              { title: '额度账户数', dataIndex: 'accountCount', width: 110 },
                              {
                                title: '总额度',
                                dataIndex: 'quotaInitial',
                                width: 110,
                                render: (v: number) =>
                                  formatMoney(v),
                              },
                              {
                                title: '已扣减',
                                dataIndex: 'quotaClaimed',
                                width: 110,
                                render: (v: number) =>
                                  formatMoney(v),
                              },
                              {
                                title: '已冻结',
                                dataIndex: 'quotaFrozen',
                                width: 110,
                                render: (v: number) =>
                                  formatMoney(v),
                              },
                              {
                                title: '可用',
                                dataIndex: 'available',
                                width: 110,
                                render: (v: number) =>
                                  formatMoney(v),
                              },
                            ]}
                          />
                        </>
                      )
                    ) : (
                      aggregateFallback
                    ),
                  },
                  {
                    key: 'quota',
                    label: '额度池',
                    children: policyDetail ? (
                      policyDetail.quotaAccounts.length === 0 ? (
                        <Typography.Text type="secondary">
                        该保单暂无额度账户（被保人开户后才有额度池明细）。
                        </Typography.Text>
                      ) : (
                        <Table
                          aria-label="额度账户明细"
                          rowKey={(r: PolicyQuotaAccountRow) =>
                            `${r.insuredIdHash}:${r.planId}:${r.quotaYear}:${r.quotaType}:${r.liabilityUuid}`
                          }
                          size="small"
                          pagination={false}
                          dataSource={policyDetail.quotaAccounts}
                          columns={[
                            { title: '证件号', dataIndex: 'insuredIdHash', ellipsis: true },
                            { title: '计划 ID', dataIndex: 'planId', width: 130, ellipsis: true },
                            { title: '额度年度', dataIndex: 'quotaYear', width: 90 },
                            { title: '维度', dataIndex: 'quotaType', width: 130 },
                            {
                              title: '责任 UUID',
                              dataIndex: 'liabilityUuid',
                              width: 120,
                              ellipsis: true,
                              render: (v: string) => v || '—',
                            },
                            {
                              title: '初始额度',
                              dataIndex: 'quotaInitial',
                              width: 110,
                              render: (v: number) =>
                                formatMoney(v),
                            },
                            {
                              title: '已扣减',
                              dataIndex: 'quotaClaimed',
                              width: 110,
                              render: (v: number) =>
                                formatMoney(v),
                            },
                            {
                              title: '已冻结',
                              dataIndex: 'quotaFrozen',
                              width: 110,
                              render: (v: number) =>
                                formatMoney(v),
                            },
                            {
                              title: '可用',
                              dataIndex: 'available',
                              width: 110,
                              render: (v: number) =>
                                formatMoney(v),
                            },
                            {
                              title: '减人状态',
                              dataIndex: 'insuredState',
                              width: 100,
                              render: (v: number) =>
                                v === 1 ? <Tag color="orange">已减人</Tag> : <Tag>正常</Tag>,
                            },
                          ]}
                        />
                      )
                    ) : (
                      aggregateFallback
                    ),
                  },
                ]}
              />
            </>
          )
        )}
      </Drawer>

      <BatchImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="批量导入保单"
        fileName="policy-template"
        columns={policyImportColumns}
        buildRequest={buildPolicyRequest}
        validateRow={validatePolicyRow}
        createOne={(req) => claimConfigApi.createPolicy(req)}
        onSuccess={() => void load()}
      />
    </div>
  );
}
