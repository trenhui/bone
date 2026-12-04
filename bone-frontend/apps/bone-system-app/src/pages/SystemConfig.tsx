import React, { useState, useEffect } from 'react';
import {
  Table,
  Button,
  Space,
  Modal,
  Form,
  Input,
  Select,
  message,
  Upload,
  Tag,
} from 'antd';
import {
  EditOutlined,
  HistoryOutlined,
  UploadOutlined,
  DownloadOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { resolveErrorMessage } from '@bone/shared-utils';
import { PageScaffold, Auth, AuthButton } from '@bone/ui';
import { BonePermissionCodes } from '@bone/shared-types';
import { useTranslation } from 'react-i18next';
import type { SystemConfig, ConfigHistory } from '@/types';
import { systemConfigApi } from '@/services/api';

const { TextArea } = Input;
const { Option } = Select;

const SystemConfigPage: React.FC = () => {
  const [configs, setConfigs] = useState<SystemConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [historyModalVisible, setHistoryModalVisible] = useState(false);
  const [selectedConfig, setSelectedConfig] = useState<SystemConfig | null>(null);
  const [historyList, setHistoryList] = useState<ConfigHistory[]>([]);
  const [form] = Form.useForm();
  const { t } = useTranslation();

  const fetchConfigs = async () => {
    setLoading(true);
    try {
      const response = await systemConfigApi.getConfig();
      if (response.code === 200) {
        // 权威字段是 records；list 是后端 PageResult 的 @Deprecated 兼容 getter，
        // 将在 @JsonIgnore 收敛后消失（Bone-API-规范 §5.3）。此处刻意只读 records。
        setConfigs(response.data.records);
      }
    } catch (error) {
      message.error(resolveErrorMessage(error, '获取配置失败'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfigs();
  }, []);

  const handleEdit = (config: SystemConfig) => {
    setSelectedConfig(config);
    form.setFieldsValue(config);
    setEditModalVisible(true);
  };

  const handleEditSubmit = async () => {
    try {
      const values = await form.validateFields();
      const response = await systemConfigApi.updateConfig({
        ...selectedConfig,
        ...values,
      });
      if (response.code === 200) {
        message.success(t('system.systemConfig.updateSuccess'));
        setEditModalVisible(false);
        fetchConfigs();
      }
    } catch (error) {
      message.error(resolveErrorMessage(error, '更新配置失败'));
    }
  };

  const handleViewHistory = async (config: SystemConfig) => {
    if (!config.id) return;
    try {
      const response = await systemConfigApi.getConfigHistory(config.id);
      if (response.code === 200) {
        setHistoryList(response.data);
        setSelectedConfig(config);
        setHistoryModalVisible(true);
      }
    } catch (error) {
      message.error(resolveErrorMessage(error, '获取配置历史失败'));
    }
  };

  const handleExport = async () => {
    try {
      const response = await systemConfigApi.exportConfig();
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'system-config.json');
      document.body.appendChild(link);
      link.click();
      message.success(t('system.systemConfig.exportSuccess'));
    } catch (error) {
      message.error(resolveErrorMessage(error, '导出配置失败'));
    }
  };

  const handleImport = async (file: File) => {
    try {
      const response = await systemConfigApi.importConfig(file);
      if (response.code === 200) {
        message.success(t('system.systemConfig.importSuccess'));
        fetchConfigs();
      }
    } catch (error) {
      message.error(resolveErrorMessage(error, '导入配置失败'));
    }
    return false;
  };

  const getTypeTag = (type: string) => {
    const colorMap: Record<string, string> = {
      SYSTEM: 'blue',
      SERVICE: 'green',
      FEATURE: 'orange',
    };
    return <Tag color={colorMap[type]}>{type}</Tag>;
  };

  const columns = [
    {
      title: t('system.systemConfig.configKeyLabel'),
      dataIndex: 'configKey',
      key: 'configKey',
    },
    {
      title: t('system.systemConfig.configValueLabel'),
      dataIndex: 'configValue',
      key: 'configValue',
      ellipsis: true,
    },
    {
      title: t('system.systemConfig.configTypeLabel'),
      dataIndex: 'configType',
      key: 'configType',
      render: getTypeTag,
    },
    {
      title: t('system.systemConfig.descriptionLabel'),
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
    },
    {
      title: t('system.systemConfig.updatedAtLabel'),
      dataIndex: 'updatedAt',
      key: 'updatedAt',
    },
    {
      title: t('system.systemConfig.actionLabel'),
      key: 'action',
      render: (_: unknown, record: SystemConfig) => (
        <Space>
          {/* 修改配置值属平台域写操作，走 SYS_CONFIG_WRITE；配置历史是只读查看，不加门禁。 */}
          <AuthButton
            code={BonePermissionCodes.SYS_CONFIG_WRITE}
            type="link"
            icon={<EditOutlined />}
            onClick={() => handleEdit(record)}
          >
            {t('system.systemConfig.editButton')}
          </AuthButton>
          <Button type="link" icon={<HistoryOutlined />} onClick={() => handleViewHistory(record)}>
            {t('system.systemConfig.historyButton')}
          </Button>
        </Space>
      ),
    },
  ];

  const historyColumns = [
    {
      title: t('system.systemConfig.oldValueLabel'),
      dataIndex: 'oldValue',
      key: 'oldValue',
      ellipsis: true,
    },
    {
      title: t('system.systemConfig.newValueLabel'),
      dataIndex: 'newValue',
      key: 'newValue',
      ellipsis: true,
    },
    {
      title: t('system.systemConfig.operatorLabel'),
      dataIndex: 'operator',
      key: 'operator',
    },
    {
      title: t('system.systemConfig.operationTimeLabel'),
      dataIndex: 'createdAt',
      key: 'createdAt',
    },
  ];

  return (

    <PageScaffold
      title="系统配置"
    >
      <div>
        <div style={{ marginBottom: 16 }}>
          <Space>
            <Button icon={<ReloadOutlined />} onClick={fetchConfigs}>
              {t('system.systemConfig.refreshButton')}
            </Button>
            {/* 导入会写入配置（POST /system/config/import），属写操作，走 SYS_CONFIG_WRITE。
              Upload 会对其 children 做 cloneElement，故用 <Auth> 包外层而非 AuthButton。 */}
            <Auth code={BonePermissionCodes.SYS_CONFIG_WRITE}>
              <Upload beforeUpload={handleImport} showUploadList={false} accept=".json">
                <Button icon={<UploadOutlined />}>{t('system.systemConfig.importButton')}</Button>
              </Upload>
            </Auth>
            {/* 导出是纯下载（POST 仅用于 blob 响应，不改服务端状态），按只读处理，不加门禁。 */}
            <Button icon={<DownloadOutlined />} onClick={handleExport}>
              {t('system.systemConfig.exportButton')}
            </Button>
          </Space>
        </div>

        <Table
          columns={columns}
          dataSource={configs}
          rowKey="id"
          loading={loading}
        />

        {/* 「确定」由 antd 内部渲染，不能替换为 AuthButton；用 <Auth> 包住 Modal，
          无权限时弹窗与确定按钮都不渲染。 */}
        <Auth code={BonePermissionCodes.SYS_CONFIG_WRITE}>
          <Modal
            title={t('system.systemConfig.editModalTitle')}
            open={editModalVisible}
            onOk={handleEditSubmit}
            onCancel={() => setEditModalVisible(false)}
          >
            <Form form={form} layout="vertical">
              <Form.Item label={t('system.systemConfig.configKeyLabel')} name="configKey">
                <Input disabled />
              </Form.Item>
              <Form.Item label={t('system.systemConfig.configValueLabel')} name="configValue" rules={[{ required: true }]}>
                <TextArea rows={4} />
              </Form.Item>
              <Form.Item label={t('system.systemConfig.configTypeLabel')} name="configType">
                <Select disabled>
                  <Option value="SYSTEM">{t('system.systemConfig.typeSystem')}</Option>
                  <Option value="SERVICE">{t('system.systemConfig.typeService')}</Option>
                  <Option value="FEATURE">{t('system.systemConfig.typeFeature')}</Option>
                </Select>
              </Form.Item>
              <Form.Item label={t('system.systemConfig.descriptionLabel')} name="description">
                <TextArea rows={2} />
              </Form.Item>
            </Form>
          </Modal>
        </Auth>

        <Modal
          title={t('system.systemConfig.historyModalTitle')}
          open={historyModalVisible}
          onCancel={() => setHistoryModalVisible(false)}
          footer={null}
          width={800}
        >
          <Table
            columns={historyColumns}
            dataSource={historyList}
            rowKey="id"
            pagination={false}
          />
        </Modal>
      </div>
    </PageScaffold>
  
  );
};

export default SystemConfigPage;
