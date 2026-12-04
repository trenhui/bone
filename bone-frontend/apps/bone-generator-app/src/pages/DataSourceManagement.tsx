import React, { useEffect, useState } from 'react';
import { Table, Button, Modal, Form, Input, Select, message, Space, Card, Typography, Divider } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, ReloadOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { dataSourceApi } from '../services/api';
import { DataSource } from '../services/types';
import { useDataSources } from '../hooks/useDataSources';
import { PageScaffold, AuthButton } from '@bone/ui';
import { BonePermissionCodes } from '@bone/shared-types';

const { Text } = Typography;
const { Option } = Select;
const { Password } = Input;

const DataSourceManagement: React.FC = () => {
  const [form] = Form.useForm();
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [editingDataSource, setEditingDataSource] = useState<DataSource | null>(null);
  const [loading, setLoading] = useState(false);
  const [testLoading, setTestLoading] = useState(false);
  
  const queryClient = useQueryClient();
  const { data: dataSources = [], isFetching } = useDataSources();

  // 数据库类型选项
  const databaseTypes = [
    { value: 'mysql', label: 'MySQL' },
    { value: 'postgresql', label: 'PostgreSQL' },
  ];

  // 监听数据库类型变化，自动设置默认端口
  const typeValue = Form.useWatch('type', form);
  useEffect(() => {
    if (typeValue) {
      let defaultPort = '';
      switch (typeValue) {
      case 'mysql':
        defaultPort = '3306';
        break;
      case 'postgresql':
        defaultPort = '5432';
        break;
      default:
        defaultPort = '3306';
      }
      form.setFieldsValue({ port: defaultPort });
    }
  }, [typeValue, form]);

  // 打开新增模态框
  const showAddModal = () => {
    form.resetFields();
    // 设置默认值
    form.setFieldsValue({
      type: 'mysql',
      host: 'localhost',
      port: '3306',
    });
    setEditingDataSource(null);
    setIsModalVisible(true);
  };

  // 打开编辑模态框
  const showEditModal = (dataSource: DataSource) => {
    setEditingDataSource(dataSource);
    form.setFieldsValue({
      name: dataSource.name,
      type: dataSource.type,
      host: dataSource.host,
      port: dataSource.port,
      database: dataSource.database,
      username: dataSource.username,
      password: dataSource.password,
    });
    setIsModalVisible(true);
  };

  // 测试连接
  const testConnection = async () => {
    try {
      setTestLoading(true);
      const values = form.getFieldsValue();
      // 先创建临时数据源以获取ID
      let dataSourceId = '';
      if (editingDataSource) {
        dataSourceId = editingDataSource.id;
      } else {
        // 创建临时数据源
        const createResponse = await dataSourceApi.create(values);
        dataSourceId = String(createResponse.data ?? '');
      }

      const response = await dataSourceApi.testConnection(dataSourceId);
      if (response.code === 200 && (response.data as { success?: boolean })?.success !== false) {
        message.success('连接成功');
      } else {
        message.error('连接失败: ' + (response.message ?? ''));
      }
      
      // 如果是新增的临时数据源，测试完成后删除
      if (!editingDataSource) {
        try {
          await dataSourceApi.delete(dataSourceId);
        } catch (error) {
          // 忽略删除错误，不影响测试结果
          console.error('删除临时数据源失败:', error);
        }
      }
    } catch (error) {
      message.error('连接失败');
      console.error('测试连接失败:', error);
    } finally {
      setTestLoading(false);
    }
  };

  // 保存数据源
  const handleSave = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);
      
      if (editingDataSource) {
        // 更新数据源
        await dataSourceApi.update(editingDataSource.id, values);
        message.success('更新成功');
      } else {
        // 创建数据源
        await dataSourceApi.create(values);
        message.success('创建成功');
      }
      
      setIsModalVisible(false);
      queryClient.invalidateQueries({ queryKey: ['dataSources'] });
    } catch (error) {
      message.error('保存失败');
      console.error('保存数据源失败:', error);
    } finally {
      setLoading(false);
    }
  };

  // 删除数据源
  const handleDelete = (id: string) => {
    Modal.confirm({
      title: '确认删除',
      content: '确定要删除这个数据源吗？',
      onOk: async () => {
        try {
          setLoading(true);
          await dataSourceApi.delete(id);
          message.success('删除成功');
          queryClient.invalidateQueries({ queryKey: ['dataSources'] });
        } catch (error) {
          message.error('删除失败');
          console.error('删除数据源失败:', error);
        } finally {
          setLoading(false);
        }
      },
    });
  };

  // 表格列定义
  const columns = [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: '类型',
      dataIndex: 'type',
      key: 'type',
      render: (type: string) => {
        const typeMap: Record<string, string> = {
          mysql: 'MySQL',
          postgresql: 'PostgreSQL',
        };
        return typeMap[type] ?? type;
      },
    },
    {
      title: '连接信息',
      dataIndex: 'host',
      key: 'host',
      render: (host: string, record: DataSource) => (
        <Text>
          {host}:{record.port}/{record.database}
        </Text>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => {
        const statusMap: Record<string, string> = {
          ACTIVE: '激活',
          INACTIVE: '未激活',
        };
        return statusMap[status] ?? status;
      },
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: DataSource) => (
        <Space size="middle">
          <AuthButton
            code={BonePermissionCodes.GENERATOR_DATASOURCES_WRITE}
            type="primary"
            icon={<EditOutlined />}
            size="small"
            onClick={() => showEditModal(record)}
          >
            编辑
          </AuthButton>
          <AuthButton
            code={BonePermissionCodes.GENERATOR_DATASOURCES_WRITE}
            danger
            icon={<DeleteOutlined />}
            size="small"
            onClick={() => handleDelete(record.id)}
          >
            删除
          </AuthButton>
        </Space>
      ),
    },
  ];

  return (

    <PageScaffold
      title="数据源管理"
    >
      <div style={{ padding: '24px' }}>
        <Card>
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginBottom: '24px' }}>
            <Space>
              <Button
                type="primary"
                icon={<ReloadOutlined />}
                loading={isFetching}
                onClick={() => queryClient.invalidateQueries({ queryKey: ['dataSources'] })}
              >
              刷新
              </Button>
              <AuthButton
                code={BonePermissionCodes.GENERATOR_DATASOURCES_WRITE}
                type="primary"
                icon={<PlusOutlined />}
                onClick={showAddModal}
              >
              新增数据源
              </AuthButton>
            </Space>
          </div>
        
          <Table
            columns={columns}
            dataSource={dataSources}
            rowKey="id"
            pagination={false}
            loading={isFetching}
          />
        </Card>

        {/* 新增/编辑模态框 */}
        <Modal
          title={editingDataSource ? '编辑数据源' : '新增数据源'}
          open={isModalVisible}
          onCancel={() => setIsModalVisible(false)}
          width={600}
          // 自定义 footer 才能给「确定」加门禁：antd 默认的确定/取消按钮是由 ModalContext
          // 内部渲染的（shared.js Footer），页面拿不到那个元素，包不进 <Auth>。
          // 传数组时antd 直接原样渲染、不做 cloneElement，故此处 AuthButton 安全。
          footer={[
            <AuthButton
              key="ok"
              code={BonePermissionCodes.GENERATOR_DATASOURCES_WRITE}
              type="primary"
              loading={loading}
              onClick={() => void handleSave()}
            >
            确定
            </AuthButton>,
            <Button key="cancel" onClick={() => setIsModalVisible(false)}>
            取消
            </Button>,
          ]}
        >
          <Form
            form={form}
            layout="vertical"
            requiredMark={false}
          >
            <Form.Item
              name="name"
              label="数据源名称"
              rules={[{ required: true, message: '请输入数据源名称' }]}
            >
              <Input placeholder="请输入数据源名称" />
            </Form.Item>
          
            <Form.Item
              name="type"
              label="数据库类型"
              rules={[{ required: true, message: '请选择数据库类型' }]}
            >
              <Select placeholder="请选择数据库类型">
                {databaseTypes.map((type) => (
                  <Option key={type.value} value={type.value}>
                    {type.label}
                  </Option>
                ))}
              </Select>
            </Form.Item>
          
            <Form.Item
              name="host"
              label="主机地址"
              rules={[{ required: true, message: '请输入主机地址' }]}
            >
              <Input placeholder="请输入主机地址" />
            </Form.Item>
          
            <Form.Item
              name="port"
              label="端口"
              rules={[{ required: true, message: '请输入端口' }]}
            >
              <Input placeholder="请输入端口" />
            </Form.Item>
          
            <Form.Item
              name="database"
              label="数据库名称"
              rules={[{ required: true, message: '请输入数据库名称' }]}
            >
              <Input placeholder="请输入数据库名称" />
            </Form.Item>
          
            <Form.Item
              name="username"
              label="用户名"
              rules={[{ required: true, message: '请输入用户名' }]}
            >
              <Input placeholder="请输入用户名" />
            </Form.Item>
          
            <Form.Item
              name="password"
              label="密码"
              rules={[{ required: true, message: '请输入密码' }]}
            >
              <Password placeholder="请输入密码" />
            </Form.Item>
          
            <Divider />
          
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              {/* 测试连接并非只读：未保存时它会先 create 一个临时数据源再 delete（见
                testConnection），属于写操作，故与数据源维护同码。 */}
              <AuthButton
                code={BonePermissionCodes.GENERATOR_DATASOURCES_WRITE}
                type="primary"
                onClick={testConnection}
                loading={testLoading}
                style={{ marginRight: '12px' }}
              >
              测试连接
              </AuthButton>
            </div>
          </Form>
        </Modal>
      </div>
    </PageScaffold>
  
  );
};

export default DataSourceManagement;