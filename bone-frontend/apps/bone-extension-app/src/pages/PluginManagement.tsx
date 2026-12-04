import React, { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Descriptions,
  Drawer,
  Dropdown,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Progress,
  Select,
  Space,
  Table,
  Tag,
  Upload,
  message,
} from 'antd';
import {
  ApiOutlined,
  CloudUploadOutlined,
  DisconnectOutlined,
  EllipsisOutlined,
  HistoryOutlined,
  PlusOutlined,
  ReloadOutlined,
  DownloadOutlined,
  RollbackOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { UploadFile } from 'antd/es/upload';
import type { MenuProps } from 'antd';
import { Auth, AuthButton, ListReport, PageScaffold, usePermission } from '@bone/ui';
import { BonePermissionCodes } from '@bone/shared-types';
import {
  bindPlugin,
  createPlugin,
  deletePlugin,
  deployPlugin,
  formatStudioError,
  listExtPoints,
  listPluginVersions,
  getDeploymentState,
  type DeploymentStateView,
  listPlugins,
  newIdempotencyKey,
  publishPluginRuntime,
  type StudioPageResult,
  rollbackPlugin,
  simulatePlugin,
  unbindPlugin,
  updatePlugin,
  uploadPlugin,
  type ExtensionPayload,
  type ExtensionRow,
  type ExtPointRow,
  downloadPluginVersion,
  type PluginVersionRow,
  type SimulateResult,
} from '@/services/extensionApi';
import DeploymentStateDiagram from '@/pages/DeploymentStateDiagram';

// ⚠ 必须用字符串 '0'：extPointId 是雪花 ID（后端 Long→String），
// 若这里留数字 0，`record.extPointId !== UNBOUND_EXT_POINT_ID` 对'0' 恒为 true，
// 「未绑定」的判断会静默失效。
const UNBOUND_EXT_POINT_ID = '0';

const PluginManagement: React.FC = () => {
  // 「更多」菜单里绑定与只读的路由探测混在一起，故在菜单项层面按权限过滤，
  // 而不是把整个 Dropdown 门禁掉。
  const { has } = usePermission();
  const canBind = has(BonePermissionCodes.EXTENSION_PLUGINS_BIND);
  const [plugins, setPlugins] = useState<ExtensionRow[]>([]);
  const [pluginTotal, setPluginTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [extPoints, setExtPoints] = useState<ExtPointRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [versionDrawerOpen, setVersionDrawerOpen] = useState(false);
  const [deploymentState, setDeploymentState] = useState<DeploymentStateView | null>(null);
  const [versionLoading, setVersionLoading] = useState(false);
  const [versions, setVersions] = useState<PluginVersionRow[]>([]);
  const [selectedPlugin, setSelectedPlugin] = useState<ExtensionRow | null>(null);
  const [editing, setEditing] = useState<ExtensionRow | null>(null);
  const [jarFile, setJarFile] = useState<File | null>(null);
  const [deploying, setDeploying] = useState<{ id: string; name: string; progress: number } | null>(
    null,
  );
  // ⚠ 插件 ID 是雪花 ID（string）；写成number 会让 472/473 行的
  // `undeployingId === record.id` 恒为 false ⇒ 卸载 loading 永不显示。
  const [undeployingId, setUndeployingId] = useState<string | null>(null);
  const [bindTarget, setBindTarget] = useState<ExtensionRow | null>(null);
  const [probeResult, setSelectedProbe] = useState<SimulateResult | null>(null);
  const [bindForm] = Form.useForm<{ extPointId: string }>();
  const [bindSubmitting, setBindSubmitting] = useState(false);
  const [form] = Form.useForm<ExtensionPayload>();
  const [uploadForm] = Form.useForm<{
    extPointId: string;
    name: string;
    className: string;
    version: string;
    description?: string;
    pluginId?: string;
  }>();
  const [uploadTarget, setUploadTarget] = useState<ExtensionRow | null>(null);
  // ⚠ 应用 ID 是雪花 ID（后端 Long→String）
  const [appFilter, setAppFilter] = useState<string | undefined>();

  const load = useCallback(
    async (p: number, ps: number) => {
      setLoading(true);
      try {
        const [pluginResult, pointResult] = await Promise.all([
          listPlugins({ page: p, size: ps, appId: appFilter }),
          listExtPoints(),
        ]);
        const pluginList = Array.isArray(pluginResult)
          ? pluginResult
          : (pluginResult as StudioPageResult<ExtensionRow>).records;
        const pluginCount = Array.isArray(pluginResult)
          ? pluginResult.length
          : (pluginResult as StudioPageResult<ExtensionRow>).total ?? pluginList.length;
        setPlugins(pluginList);
        setPluginTotal(pluginCount);
        setExtPoints(Array.isArray(pointResult) ? pointResult : pointResult.records);
      } catch (e) {
        message.error(formatStudioError(e, '加载插件失败'));
      } finally {
        setLoading(false);
      }
    },
    [appFilter],
  );

  useEffect(() => {
    load(page, pageSize);
  }, [load, page, pageSize]);

  const extPointName = (extPointId: string) => {
    if (!extPointId || extPointId === UNBOUND_EXT_POINT_ID) {
      return '未绑定';
    }
    return extPoints.find((p) => p.id === extPointId)?.name ?? `#${extPointId}`;
  };

  const isBound = (record: ExtensionRow) =>
    record.extPointId != null && record.extPointId !== UNBOUND_EXT_POINT_ID;

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  // 弹窗渲染后再回填表单：Form 挂载后操作实例，避免 useForm 未连接告警
  useEffect(() => {
    if (!modalOpen) return;
    form.resetFields();
    if (editing) {
      form.setFieldsValue({
        extPointId: editing.extPointId,
        appId: editing.appId ?? undefined,
        name: editing.name,
        description: editing.description,
        className: editing.className,
        tenantCode: editing.tenantCode,
        bizCode: editing.bizCode,
        priority: editing.priority,
        config: editing.config,
        enabled: editing.enabled,
      });
    } else {
      form.setFieldsValue({
        enabled: true,
        priority: 100,
        tenantCode: '*',
        bizCode: '*',
      });
    }
  }, [modalOpen, editing, form]);

  const openUpload = (plugin?: ExtensionRow) => {
    setUploadTarget(plugin ?? null);
    setJarFile(null);
    setUploadOpen(true);
  };

  // 上传弹窗渲染后再回填表单
  useEffect(() => {
    if (!uploadOpen) return;
    uploadForm.resetFields();
    if (uploadTarget) {
      uploadForm.setFieldsValue({
        pluginId: uploadTarget.id,
        extPointId: uploadTarget.extPointId,
        name: uploadTarget.name,
        className: uploadTarget.className,
        version: '',
        description: uploadTarget.description,
      });
    } else {
      uploadForm.setFieldsValue({ version: '1.0.0' });
    }
  }, [uploadOpen, uploadTarget, uploadForm]);

  const openVersions = async (plugin: ExtensionRow) => {
    setSelectedPlugin(plugin);
    setVersionDrawerOpen(true);
    setVersionLoading(true);
    setDeploymentState(null);
    try {
      const [vs, state] = await Promise.all([
        listPluginVersions(plugin.id),
        getDeploymentState(plugin.id).catch(() => null),
      ]);
      setVersions(vs);
      setDeploymentState(state);
    } catch (e) {
      message.error(formatStudioError(e, '加载版本失败'));
    } finally {
      setVersionLoading(false);
    }
  };

  const openEdit = (record: ExtensionRow) => {
    setEditing(record);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    try {
      if (editing?.id) {
        await updatePlugin(editing.id, values, { version: editing.version });
        message.success('更新成功');
      } else {
        await createPlugin(values, { idempotencyKey: newIdempotencyKey() });
        message.success('创建成功');
      }
      setModalOpen(false);
      load(page, pageSize);
    } catch (e) {
      message.error(formatStudioError(e, '保存失败'));
    }
  };

  const handleUpload = async () => {
    const values = await uploadForm.validateFields();
    if (!jarFile) {
      message.warning('请选择 JAR 插件包');
      return;
    }
    try {
      await uploadPlugin({
        file: jarFile,
        name: values.name,
        className: values.className,
        extPointId: values.pluginId ? undefined : values.extPointId,
        pluginId: values.pluginId,
        version: values.version || '1.0.0',
        description: values.description,
      });
      message.success('上传成功');
      setUploadOpen(false);
      load(page, pageSize);
    } catch (e) {
      message.error(formatStudioError(e, '上传失败'));
    }
  };

  const handleDeploy = async (record: ExtensionRow, deploy: boolean) => {
    if (!deploy) {
      setUndeployingId(record.id);
      const hide = message.loading('卸载中…', 0);
      try {
        await deployPlugin(record.id, false, { sync: true });
        hide();
        message.success('已卸载');
        load(page, pageSize);
      } catch (e) {
        hide();
        message.error(formatStudioError(e, '卸载失败'));
      } finally {
        setUndeployingId(null);
      }
      return;
    }
    setDeploying({ id: record.id, name: record.name, progress: 0 });
    try {
      await deployPlugin(record.id, true, {
        sync: false,
        onProgress: (progress) =>
          setDeploying((prev) => (prev ? { ...prev, progress } : null)),
      });
      message.success('部署成功');
      load(page, pageSize);
    } catch (e) {
      message.error(formatStudioError(e, '部署失败'));
    } finally {
      setDeploying(null);
    }
  };

  const handlePublish = async (id: string) => {
    try {
      await publishPluginRuntime(id);
      message.success('已推送到运行时');
    } catch (e) {
      message.error(formatStudioError(e, '发布失败'));
    }
  };

  const handleSimulate = async (id: string) => {
    try {
      const result = await simulatePlugin(id);
      setSelectedProbe(result);
    } catch (e) {
      message.error(formatStudioError(e, '路由探测失败'));
    }
  };

  const handleRollback = async (pluginId: string, version?: string) => {
    try {
      await rollbackPlugin(pluginId, version);
      message.success(version ? `已回滚到 ${version}` : '已回滚到上一版本');
      if (selectedPlugin?.id === pluginId) {
        await openVersions({ ...selectedPlugin, id: pluginId });
      }
      load(page, pageSize);
    } catch (e) {
      message.error(formatStudioError(e, '回滚失败'));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deletePlugin(id);
      message.success('已删除');
      load(page, pageSize);
    } catch (e) {
      message.error(formatStudioError(e, '删除失败'));
    }
  };

  const openBind = (record: ExtensionRow) => {
    setBindTarget(record);
  };

  // 绑定弹窗渲染后再回填表单：Form 挂载后操作实例，避免 useForm 未连接告警
  useEffect(() => {
    if (!bindTarget) return;
    bindForm.resetFields();
    bindForm.setFieldsValue({
      extPointId: isBound(bindTarget) ? bindTarget.extPointId : (extPoints[0]?.id ?? 0),
    });
  }, [bindTarget, bindForm, extPoints]);

  const handleBindSubmit = async () => {
    if (!bindTarget) return;
    const { extPointId } = await bindForm.validateFields();
    setBindSubmitting(true);
    try {
      await bindPlugin(bindTarget.id, extPointId);
      message.success(`已绑定到「${extPointName(extPointId)}」`);
      setBindTarget(null);
      load(page, pageSize);
    } catch (e) {
      message.error(formatStudioError(e, '绑定失败'));
    } finally {
      setBindSubmitting(false);
    }
  };

  const handleUnbind = async (record: ExtensionRow) => {
    try {
      await unbindPlugin(record.id);
      message.success('已解绑');
      load(page, pageSize);
    } catch (e) {
      message.error(formatStudioError(e, '解绑失败'));
    }
  };

  const buildMoreMenu = (record: ExtensionRow): MenuProps['items'] => {
    const items: NonNullable<MenuProps['items']> = [];
    // 绑定/解绑是插件与扩展点的绑定关系维护，走 EXTENSION_PLUGINS_BIND。
    // 无权限时整个菜单项不出现（而非置灰），避免诱导权限申请。
    if (canBind) {
      items.push({
        key: 'bind',
        icon: <ApiOutlined />,
        label: isBound(record) ? '重新绑定扩展点…' : '绑定扩展点…',
        onClick: () => openBind(record),
      });
    }
    if (isBound(record) && canBind) {
      items.push({
        key: 'unbind',
        icon: <DisconnectOutlined />,
        danger: true,
        disabled: record.enabled,
        label: record.enabled ? (
          <span>解绑扩展点（请先卸载）</span>
        ) : (
          <Popconfirm
            title={`解绑「${record.name}」与「${extPointName(record.extPointId)}」？`}
            description="解绑后插件将不参与该扩展点路由，需重新绑定后才能再次部署到该点。"
            onConfirm={() => handleUnbind(record)}
            okText="解绑"
            cancelText="取消"
          >
            <span>解绑扩展点</span>
          </Popconfirm>
        ),
      });
    }
    if (record.enabled) {
      items.push({
        key: 'simulate',
        icon: <ReloadOutlined />,
        label: '路由探测',
        onClick: () => handleSimulate(record.id),
      });
    }
    return items;
  };

  const columns: ColumnsType<ExtensionRow> = [
    { title: 'ID', dataIndex: 'id', width: 72 },
    { title: '名称', dataIndex: 'name', ellipsis: true },
    {
      title: '扩展点',
      dataIndex: 'extPointId',
      width: 160,
      render: (id: string) =>
        id && id !== UNBOUND_EXT_POINT_ID ? (
          extPointName(id)
        ) : (
          <Tag color="warning">未绑定</Tag>
        ),
    },
    { title: '实现类', dataIndex: 'className', ellipsis: true },
    {
      title: '归属应用',
      dataIndex: 'appId',
      width: 96,
      render: (appId?: string | null) =>
        appId ? `#${appId}` : <Tag color="default">平台通用</Tag>,
    },
    { title: '优先级', dataIndex: 'priority', width: 80 },
    {
      title: '状态',
      dataIndex: 'enabled',
      width: 88,
      render: (enabled: boolean) => (
        <Tag color={enabled ? 'processing' : 'default'}>{enabled ? '已部署' : '未部署'}</Tag>
      ),
    },
    {
      title: '操作',
      key: 'action',
      width: 360,
      render: (_, record) => {
        const deployDisabled = !isBound(record) && !record.enabled;
        return (
          <Space size="small" wrap>
            <AuthButton
              code={BonePermissionCodes.EXTENSION_PLUGINS_WRITE}
              type="link"
              size="small"
              onClick={() => openEdit(record)}
            >
              编辑
            </AuthButton>
            <Button type="link" size="small" icon={<HistoryOutlined />} onClick={() => openVersions(record)}>
              版本
            </Button>
            <AuthButton
              code={BonePermissionCodes.EXTENSION_PLUGINS_WRITE}
              type="link"
              size="small"
              icon={<UploadOutlined />}
              onClick={() => openUpload(record)}
            >
              上传包
            </AuthButton>
            {/* 部署/卸载同属部署域动作，走 EXTENSION_PLUGINS_DEPLOY（与发布分权，SoD）。 */}
            {record.enabled ? (
              <AuthButton
                code={BonePermissionCodes.EXTENSION_PLUGINS_DEPLOY}
                type="link"
                size="small"
                loading={undeployingId === record.id}
                disabled={(!!deploying || undeployingId != null) && undeployingId !== record.id}
                onClick={() => handleDeploy(record, false)}
              >
                卸载
              </AuthButton>
            ) : (
              <AuthButton
                code={BonePermissionCodes.EXTENSION_PLUGINS_DEPLOY}
                type="link"
                size="small"
                loading={deploying?.id === record.id}
                disabled={
                  deployDisabled ||
                  ((!!deploying || undeployingId != null) && deploying?.id !== record.id)
                }
                title={deployDisabled ? '请先绑定扩展点再部署' : undefined}
                onClick={() => handleDeploy(record, true)}
              >
                部署
              </AuthButton>
            )}
            {/* 推送到运行时属「生效切换」，与部署分权：EXTENSION_RUNTIME_PUBLISH。 */}
            <AuthButton
              code={BonePermissionCodes.EXTENSION_RUNTIME_PUBLISH}
              type="link"
              size="small"
              icon={<CloudUploadOutlined />}
              onClick={() => handlePublish(record.id)}
            >
              推送运行时
            </AuthButton>
            {/* 「更多」里混有写操作（绑定/解绑）与只读操作（路由探测），
                故 Dropdown 本身不门禁，只在菜单项层面过滤：否则无绑定权的人会连带
                看不到「路由探测」。Dropdown 会对其 children 做 cloneElement，
                所以此处保持 <Button> 而非 AuthButton。 */}
            <Dropdown menu={{ items: buildMoreMenu(record) }} trigger={['click']}>
              <Button type="link" size="small" icon={<EllipsisOutlined />}>
                更多
              </Button>
            </Dropdown>
            {/* 删除被 Popconfirm 包住，只能用 <Auth> 包外层：AuthButton 无权限时返回 null，
                会成为 Popconfirm 的 children，antd 对其 cloneElement 会抛异常。 */}
            <Auth code={BonePermissionCodes.EXTENSION_PLUGINS_WRITE}>
              <Popconfirm title="确认删除？" onConfirm={() => handleDelete(record.id)}>
                <Button type="link" size="small" danger>
                  删除
                </Button>
              </Popconfirm>
            </Auth>
          </Space>
        );
      },
    },
  ];

  const handleDownloadVersion = async (pluginId: string, version: string) => {
    try {
      await downloadPluginVersion(pluginId, version);
      message.success('制品下载已开始');
    } catch (e) {
      message.error(formatStudioError(e, '下载失败'));
    }
  };

  const versionColumns: ColumnsType<PluginVersionRow> = [
    { title: '版本', dataIndex: 'version', width: 100 },
    {
      title: '部署状态',
      dataIndex: 'deploymentStatus',
      width: 110,
      render: (status?: string) => (status ? <Tag>{status}</Tag> : '—'),
    },
    {
      title: '状态',
      dataIndex: 'active',
      width: 80,
      render: (active: boolean) => (
        <Tag color={active ? 'green' : 'default'}>{active ? '当前' : '历史'}</Tag>
      ),
    },
    {
      title: '大小',
      dataIndex: 'fileSize',
      width: 100,
      render: (size: number) => `${(size / 1024).toFixed(1)} KB`,
    },
    { title: '校验和', dataIndex: 'checksum', ellipsis: true },
    {
      title: '操作',
      key: 'action',
      width: 160,
      render: (_, row) => (
        <Space size="small">
          <Button
            type="link"
            size="small"
            icon={<DownloadOutlined />}
            onClick={() => selectedPlugin && handleDownloadVersion(selectedPlugin.id, row.version)}
          >
            下载
          </Button>
          {/* 下载是读取制品（GET），属只读操作，按约束不加门禁；回滚会真实切换生效版本，属写操作。 */}
          {!row.active && selectedPlugin ? (
            <AuthButton
              code={BonePermissionCodes.EXTENSION_PLUGINS_DEPLOY}
              type="link"
              size="small"
              icon={<RollbackOutlined />}
              onClick={() => handleRollback(selectedPlugin.id, row.version)}
            >
              回滚
            </AuthButton>
          ) : null}
        </Space>
      ),
    },
  ];

  const registerButton = (
    <AuthButton
      code={BonePermissionCodes.EXTENSION_PLUGINS_WRITE}
      type="primary"
      icon={<PlusOutlined />}
      onClick={openCreate}
    >
      注册插件
    </AuthButton>
  );

  return (
    <>
      <PageScaffold
        title="插件仓库"
        subtitle="注册扩展点实现、上传 JAR 并管理版本；插件按优先级在扩展点内排序生效。"
        actions={(
          <>
            {registerButton}
            <AuthButton
              code={BonePermissionCodes.EXTENSION_PLUGINS_WRITE}
              icon={<UploadOutlined />}
              onClick={() => openUpload()}
            >
              上传 JAR
            </AuthButton>
            <Button icon={<ReloadOutlined />} onClick={() => load(page, pageSize)}>
              刷新
            </Button>
          </>
        )}
      >
        <ListReport
          ariaLabel="插件列表"
          rowKey="id"
          rows={plugins}
          columns={columns}
          loading={loading}
          pagination={{
            page,
            size: pageSize,
            total: pluginTotal,
            onChange: (p, ps) => {
              setPage(p);
              setPageSize(ps);
            },
          }}
          filters={(
            // 应用 ID 是雪花 ID（19 位），必须文本输入：InputNumber 走 number 会丢精度
            <Input
              aria-label="按归属应用 ID 过滤"
              placeholder="按归属应用 ID 过滤"
              style={{ width: 180 }}
              value={appFilter}
              onChange={(e) => {
                setPage(1);
                setAppFilter(e.target.value || undefined);
              }}
            />
          )}
          empty={{ title: '还没有插件', description: '先在扩展点下注册实现，再上传 JAR 部署。', action: registerButton }}
        />
      </PageScaffold>

      {/* 弹窗「确定」由 antd 内部渲染，无法替换为 AuthButton；用 <Auth> 包住 Modal，
          无权限时弹窗与确定按钮都不渲染。 */}
      <Auth code={BonePermissionCodes.EXTENSION_PLUGINS_WRITE}>
        <Modal
          title={editing ? '编辑插件' : '注册插件'}
          open={modalOpen}
          onOk={handleSubmit}
          onCancel={() => setModalOpen(false)}
          width={560}
          forceRender
          destroyOnHidden
        >
          <Form form={form} layout="vertical">
            <Form.Item name="extPointId" label="关联扩展点" rules={[{ required: true }]}>
              <Select
                options={extPoints.map((p) => ({ value: p.id, label: `${p.name} (#${p.id})` }))}
                placeholder="选择扩展点"
              />
            </Form.Item>
            <Form.Item name="name" label="插件名称" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item
              name="appId"
              label="归属应用 ID"
              tooltip="bone_application 的应用 ID；留空表示平台通用插件（5a G1）"
            >
              <InputNumber min={1} style={{ width: '100%' }} placeholder="留空 = 平台通用" />
            </Form.Item>
            <Form.Item name="className" label="实现类" rules={[{ required: true }]}>
              <Input placeholder="com.bone.example.MyExtension" />
            </Form.Item>
            <Form.Item name="priority" label="优先级">
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="tenantCode" label="租户">
              <Input />
            </Form.Item>
            <Form.Item name="bizCode" label="业务码">
              <Input />
            </Form.Item>
            <Form.Item name="config" label="路由配置 (JSON)">
              <Input.TextArea rows={3} placeholder='{"traffic":80,"defaultImpl":true}' />
            </Form.Item>
            <Form.Item name="description" label="描述">
              <Input.TextArea rows={2} />
            </Form.Item>
          </Form>
        </Modal>
      </Auth>

      <Auth code={BonePermissionCodes.EXTENSION_PLUGINS_WRITE}>
        <Modal
          title="上传插件 JAR"
          open={uploadOpen}
          onOk={handleUpload}
          onCancel={() => setUploadOpen(false)}
          width={560}
          forceRender
          destroyOnHidden
        >
          <Form form={uploadForm} layout="vertical">
            <Form.Item name="pluginId" hidden>
              <Input />
            </Form.Item>
            <Form.Item
              name="extPointId"
              label="关联扩展点"
              rules={[{ required: !uploadTarget, message: '请选择扩展点' }]}
            >
              <Select
                disabled={!!uploadTarget}
                options={extPoints.map((p) => ({ value: p.id, label: `${p.name} (#${p.id})` }))}
              />
            </Form.Item>
            <Form.Item name="name" label="插件名称" rules={[{ required: true }]}>
              <Input disabled={!!uploadPlugin} />
            </Form.Item>
            <Form.Item name="className" label="实现类" rules={[{ required: true }]}>
              <Input disabled={!!uploadPlugin} />
            </Form.Item>
            <Form.Item name="version" label="版本号" rules={[{ required: true }]}>
              <Input placeholder="1.0.0" />
            </Form.Item>
            <Form.Item name="description" label="描述">
              <Input.TextArea rows={2} />
            </Form.Item>
            <Form.Item label="JAR 文件" required>
              <Upload
                accept=".jar"
                maxCount={1}
                beforeUpload={(file) => {
                  setJarFile(file);
                  return false;
                }}
                onRemove={() => setJarFile(null)}
                fileList={
                  jarFile
                    ? [{ uid: '-1', name: jarFile.name, status: 'done' } as UploadFile]
                    : []
                }
              >
                <Button icon={<UploadOutlined />}>选择 JAR 文件</Button>
              </Upload>
            </Form.Item>
          </Form>
        </Modal>
      </Auth>

      <Modal
        title="正在部署插件"
        open={!!deploying}
        footer={null}
        closable={false}
        maskClosable={false}
        width={420}
      >
        {deploying ? (
          <>
            <p style={{ marginBottom: 12 }}>
              {deploying.name}（#{deploying.id}）
            </p>
            <Progress
              percent={deploying.progress}
              status={deploying.progress >= 100 ? 'success' : 'active'}
            />
            <p style={{ marginTop: 8, color: 'rgba(0,0,0,0.45)', fontSize: 12 }}>
              大制品部署为异步任务，完成后将自动刷新列表
            </p>
          </>
        ) : null}
      </Modal>

      <Drawer
        title={selectedPlugin ? `版本历史 — ${selectedPlugin.name}` : '版本历史'}
        open={versionDrawerOpen}
        onClose={() => setVersionDrawerOpen(false)}
        width={640}
        extra={
          selectedPlugin ? (
            <AuthButton
              code={BonePermissionCodes.EXTENSION_PLUGINS_DEPLOY}
              icon={<RollbackOutlined />}
              onClick={() => handleRollback(selectedPlugin.id)}
            >
              回滚上一版本
            </AuthButton>
          ) : null
        }
      >
        <DeploymentStateDiagram state={deploymentState} />
        <div style={{ height: 16 }} />
        <Table
          rowKey="id"
          loading={versionLoading}
          columns={versionColumns}
          dataSource={versions}
          pagination={false}
          size="small"
        />
      </Drawer>

      <Auth code={BonePermissionCodes.EXTENSION_PLUGINS_BIND}>
        <Modal
          title={bindTarget ? `绑定扩展点 — ${bindTarget.name}` : '绑定扩展点'}
          open={!!bindTarget}
          onOk={handleBindSubmit}
          confirmLoading={bindSubmitting}
          onCancel={() => setBindTarget(null)}
          okText="确认绑定"
          cancelText="取消"
          forceRender
          destroyOnHidden
          width={520}
        >
          {bindTarget ? (
            <Form form={bindForm} layout="vertical" preserve={false}>
              {isBound(bindTarget) && (
                <p style={{ color: 'rgba(0,0,0,0.55)', marginBottom: 16 }}>
                当前绑定：<strong>{extPointName(bindTarget.extPointId)}</strong>
                ，选择新的扩展点将覆盖原绑定。
                </p>
              )}
              <Form.Item
                name="extPointId"
                label="目标扩展点"
                rules={[{ required: true, message: '请选择目标扩展点' }]}
              >
                <Select
                  placeholder="选择扩展点"
                  showSearch
                  optionFilterProp="label"
                  options={extPoints
                    .filter((p) => p.enabled !== false)
                    .map((p) => ({
                      value: p.id,
                      label: `${p.name} (#${p.id})`,
                    }))}
                  notFoundContent="没有可用扩展点，请先到「扩展点管理」启用"
                />
              </Form.Item>
              <p style={{ color: 'rgba(0,0,0,0.45)', fontSize: 12 }}>
              提示：绑定后插件仍处于「未部署」状态，需在表格中执行「部署」才能进入路由。
              </p>
            </Form>
          ) : null}
        </Modal>
      </Auth>

      <Modal
        title={probeResult ? `路由探测 — ${probeResult.pluginName}` : '路由探测'}
        open={!!probeResult}
        footer={null}
        onCancel={() => setSelectedProbe(null)}
        width={640}
      >
        {probeResult ? (
          <div>
            <p style={{ marginBottom: 12 }}>
              {probeResult.valid ? (
                <Tag color="success">元数据校验通过</Tag>
              ) : (
                <Tag color="error">校验失败</Tag>
              )}
              {probeResult.publishedToRuntime ? (
                <Tag color="processing">路由已发布</Tag>
              ) : (
                <Tag color="warning">路由未发布</Tag>
              )}
            </p>
            {probeResult.validationErrors?.length ? (
              <ul style={{ color: '#cf1322', fontSize: 12, marginBottom: 12 }}>
                {probeResult.validationErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            ) : null}
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label="扩展点" span={2}>
                <code style={{ fontSize: 12 }}>{probeResult.extensionPoint ?? '-'}</code>
              </Descriptions.Item>
              <Descriptions.Item label="实现类" span={2}>
                <code style={{ fontSize: 12 }}>{probeResult.className ?? '-'}</code>
              </Descriptions.Item>
              <Descriptions.Item label="路由编码">{probeResult.code ?? '-'}</Descriptions.Item>
              <Descriptions.Item label="启停">
                {probeResult.enabled ? '已启用' : '已停用'}
              </Descriptions.Item>
              <Descriptions.Item label="租户维度">{probeResult.tenant || '全租户'}</Descriptions.Item>
              <Descriptions.Item label="场景维度">{probeResult.scenario || '-'}</Descriptions.Item>
              <Descriptions.Item label="优先级">{probeResult.priority ?? '-'}</Descriptions.Item>
              <Descriptions.Item label="灰度流量">
                {probeResult.traffic != null ? `${probeResult.traffic}%` : '-'}
              </Descriptions.Item>
            </Descriptions>
            <p style={{ color: 'rgba(0,0,0,0.55)', fontSize: 12, marginTop: 12 }}>
              {probeResult.message}
              。探测动作已留痕到运行日志（PROBE），与业务进程上报的真实执行（INVOKE）区分。
            </p>
          </div>
        ) : null}
      </Modal>
    </>
  );
};

export default PluginManagement;
