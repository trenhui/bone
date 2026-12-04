import React, { useCallback, useEffect, useState } from 'react';
import {
  Card,
  Button,
  Modal,
  Form,
  Input,
  Select,
  Popconfirm,
  Space,
  Tag,
  Descriptions,
  InputNumber
} from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import { PageScaffold, Auth, AuthButton } from '@bone/ui';
import { BonePermissionCodes } from '@bone/shared-types';
import { ProTable } from '@ant-design/pro-components';
import type { ProColumns } from '@ant-design/pro-components';
import type {
  MasterDataField,
  CreateMasterDataFieldReq,
} from '../types';
import { masterDataFieldApi } from '../services/api';
import { useEntityScope } from '../context/EntityScopeContext';
import EntityScopeSelect from '../components/EntityScopeSelect';
import { useMessage } from '../App';
import { resolveErrorMessage } from '@bone/shared-utils';

const { Option } = Select;
const { TextArea } = Input;

const FieldManagement: React.FC = () => {
  const message = useMessage();
  const [form] = Form.useForm();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [currentField, setCurrentField] = useState<MasterDataField | null>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fields, setFields] = useState<MasterDataField[]>([]);
  // 模型选择已提升为全局作用域（EntityScopeContext），跨页面共享
  const { entities: entityOptions, entityId: selectedEntityId } = useEntityScope();

  const fetchFields = useCallback(async (entityId: string) => {
    setLoading(true);
    try {
      const response = await masterDataFieldApi.listByEntityId(entityId);
      if (response.code === 200) {
        setFields(response.data);
      } else {
        message.error(response.message);
      }
    } catch {
      message.error('获取字段列表失败');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    if (selectedEntityId) {
      void fetchFields(selectedEntityId);
    }
  }, [selectedEntityId, fetchFields]);

  // 打开创建模态框
  const handleAdd = () => {
    if (!selectedEntityId) {
      message.warning('请先选择一个模型');
      return;
    }
    setIsEditMode(false);
    setCurrentField(null);
    form.resetFields();
    form.setFieldsValue({ masterDataEntityId: selectedEntityId });
    setIsModalOpen(true);
  };

  // 打开编辑模态框
  const handleEdit = (record: MasterDataField) => {
    setIsEditMode(true);
    setCurrentField(record);
    form.setFieldsValue({
      name: record.name,
      code: record.code,
      type: record.type,
      length: record.length,
      required: record.required,
      defaultValue: record.defaultValue,
      description: record.description,
      sortOrder: record.sortOrder,
      minValue: record.minValue,
      maxValue: record.maxValue
    });
    setIsModalOpen(true);
  };

  // 打开查看模态框
  const handleView = (record: MasterDataField) => {
    setCurrentField(record);
    setIsViewModalOpen(true);
  };

  // 删除字段
  const handleDelete = async (id: string) => {
    try {
      const response = await masterDataFieldApi.delete(id);
      if (response.code === 200) {
        message.success('删除成功');
        if (selectedEntityId) {
          fetchFields(selectedEntityId);
        }
      } else {
        message.error(response.message);
      }
    } catch (error) {
      message.error('删除失败');
    }
  };

  // 提交表单
  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      let response;
      if (isEditMode && currentField) {
        response = await masterDataFieldApi.update(currentField.id, values);
      } else {
        response = await masterDataFieldApi.create(values as CreateMasterDataFieldReq);
      }
      if (response.code === 200) {
        message.success(isEditMode ? '更新成功' : '创建成功');
        setIsModalOpen(false);
        if (selectedEntityId) {
          fetchFields(selectedEntityId);
        }
      } else {
        message.error(response.message);
      }
    } catch (error) {
      // 表单校验失败由 antd 就地标红；接口错误必须出声——此前只 console.error，
      // 编码重复 409 时弹窗不动、页面零提示（造数实证：字段管理点了「确定」没反应）。
      const isFieldError = !!(error as { errorFields?: unknown } | null)?.errorFields;
      if (!isFieldError) message.error(resolveErrorMessage(error, '保存字段失败'));
    }
  };

  // 字段类型选项
  const fieldTypes = [
    { value: 'STRING', label: '字符串' },
    { value: 'NUMBER', label: '数字' },
    { value: 'DATE', label: '日期' },
    { value: 'BOOLEAN', label: '布尔值' },
    { value: 'TEXT', label: '文本' }
  ];

  // 表格列定义
  const columns = [
    {
      title: '字段名称',
      dataIndex: 'name',
      key: 'name',
      render: (text: string, record: MasterDataField) => (
        <a onClick={() => handleView(record)}>{text}</a>
      )
    },
    {
      title: '字段编码',
      dataIndex: 'code',
      key: 'code',
      render: (text?: string) => text || <span style={{ color: '#bfbfbf' }}>-</span>
    },
    {
      title: '字段类型',
      dataIndex: 'type',
      key: 'type',
      render: (type: string) => {
        const typeMap = {
          STRING: '字符串',
          NUMBER: '数字',
          DATE: '日期',
          BOOLEAN: '布尔值',
          TEXT: '文本'
        };
        return typeMap[type as keyof typeof typeMap] || type;
      }
    },
    {
      title: '长度',
      dataIndex: 'length',
      key: 'length',
      render: (length: number) => length || '-'
    },
    {
      title: '是否必填',
      dataIndex: 'required',
      key: 'required',
      render: (required: boolean) => (
        <Tag color={required ? 'red' : 'green'}>{required ? '是' : '否'}</Tag>
      )
    },
    {
      title: '默认值',
      dataIndex: 'defaultValue',
      key: 'defaultValue',
      render: (defaultValue: string) => defaultValue || '-'
    },
    {
      title: '值域',
      key: 'range',
      render: (_: unknown, record: MasterDataField) => {
        if (record.type !== 'NUMBER') {
          return <span style={{ color: '#bfbfbf' }}>不适用</span>;
        }
        if (record.minValue == null && record.maxValue == null) {
          return <span style={{ color: '#bfbfbf' }}>未限制</span>;
        }
        const lo = record.minValue == null ? '-∞' : record.minValue;
        const hi = record.maxValue == null ? '+∞' : record.maxValue;
        return <Tag color="blue">{`[${lo}, ${hi}]`}</Tag>;
      }
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      ellipsis: true
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: MasterDataField) => (
        <Space size="middle">
          <AuthButton
            code={BonePermissionCodes.MASTERDATA_ENTITIES_WRITE}
            type="primary"
            icon={<EditOutlined />}
            onClick={() => handleEdit(record)}
          >
            编辑
          </AuthButton>
          {/* Popconfirm 会对 children 做 cloneElement：用 <Auth> 包外层，不能把内部 Button 换成 AuthButton */}
          <Auth code={BonePermissionCodes.MASTERDATA_ENTITIES_WRITE}>
            <Popconfirm
              title="确定要删除吗？"
              onConfirm={() => handleDelete(record.id)}
              okText="确定"
              cancelText="取消"
            >
              <Button danger icon={<DeleteOutlined />}>删除</Button>
            </Popconfirm>
          </Auth>
        </Space>
      )
    }
  ];

  return (

    <PageScaffold
      title="字段管理"
    >
      <div style={{ padding: '20px' }}>
        <Card title="主数据字段管理">
          {/* 模型选择 */}
          <Form layout="inline" style={{ marginBottom: 16 }}>
            <Form.Item label="选择模型">
              <EntityScopeSelect showStatus={false} />
            </Form.Item>
            <Form.Item>
              <AuthButton code={BonePermissionCodes.MASTERDATA_ENTITIES_WRITE} type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
              创建字段
              </AuthButton>
            </Form.Item>
          </Form>

          {/* 字段列表 */}
          <ProTable
            options={false}
            columns={columns as ProColumns<MasterDataField>[]}
            dataSource={fields}
            // ★ 必须显式 rowKey：MasterDataField 没有 `key` 字段，不指定则每行 React key 恒为
            //   undefined，每次渲染都打「Each child in a list should have a unique key prop」。
            rowKey={(r: MasterDataField) => String(r.id)}
            loading={loading}
            pagination={{ pageSize: 10 }}
            locale={{ emptyText: '请先选择一个模型' }}
          />
        </Card>

        {/* 创建/编辑模态框 */}
        <Modal
          title={isEditMode ? '编辑字段' : '创建字段'}
          open={isModalOpen}
          onOk={handleSubmit}
          onCancel={() => setIsModalOpen(false)}
          width={600}
        >
          <Form form={form} layout="vertical">
            <Form.Item
              name="masterDataEntityId"
              label="所属模型"
              rules={[{ required: true, message: '请选择所属模型' }]}
            >
              <Select disabled>
                {entityOptions.map(entity => (
                  <Option key={entity.id} value={entity.id}>
                    {entity.name}
                  </Option>
                ))}
              </Select>
            </Form.Item>
            <Form.Item
              name="name"
              label="字段名称"
              rules={[{ required: true, message: '请输入字段名称' }]}
            >
              <Input placeholder="请输入字段名称" />
            </Form.Item>
            {/* 字段编码：md_field.code 为 NOT NULL，后端 CreateMasterDataFieldReq 上还有 @NotBlank。
              缺了这一项时创建必然 400「code: 字段编码不能为空」——整个「建字段」功能在 UI 上不可用，
              且下游「记录管理」因模型零字段也无法建记录。 */}
            <Form.Item
              name="code"
              label="字段编码"
              extra="记录数据 JSON 的键，创建后不建议修改"
              rules={[
                { required: true, message: '请输入字段编码' },
                {
                  pattern: /^[A-Za-z_][A-Za-z0-9_]*$/,
                  message: '只能由字母、数字、下划线组成，且不能以数字开头',
                },
              ]}
            >
              <Input placeholder="如 customer_name" />
            </Form.Item>
            <Form.Item
              name="type"
              label="字段类型"
              rules={[{ required: true, message: '请选择字段类型' }]}
            >
              <Select placeholder="请选择字段类型">
                {fieldTypes.map(type => (
                  <Option key={type.value} value={type.value}>
                    {type.label}
                  </Option>
                ))}
              </Select>
            </Form.Item>
            <Form.Item name="length" label="长度">
              <InputNumber placeholder="请输入长度" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="required" label="是否必填">
              <Select placeholder="请选择">
                <Option value={true}>是</Option>
                <Option value={false}>否</Option>
              </Select>
            </Form.Item>
            <Form.Item
              name="sortOrder"
              label="显示顺序"
              extra="数字越小越靠前，留空默认按创建顺序"
            >
              <InputNumber placeholder="0" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="defaultValue" label="默认值">
              <Input placeholder="请输入默认值" />
            </Form.Item>
            <Form.Item noStyle shouldUpdate={(prev, next) => prev.type !== next.type}>
              {({ getFieldValue }) =>
                getFieldValue('type') === 'NUMBER' ? (
                  <Space size={12} style={{ display: 'flex' }}>
                    <Form.Item
                      name="minValue"
                      label="取值下限"
                      style={{ flex: 1 }}
                      rules={[
                        {
                          validator: (_rule, value) =>
                            value == null ||
                          getFieldValue('maxValue') == null ||
                          value <= getFieldValue('maxValue')
                              ? Promise.resolve()
                              : Promise.reject(new Error('下限不得大于上限'))
                        }
                      ]}
                    >
                      <InputNumber
                        placeholder="不限则留空"
                        style={{ width: '100%' }}
                        stringMode={false}
                      />
                    </Form.Item>
                    <Form.Item
                      name="maxValue"
                      label="取值上限"
                      style={{ flex: 1 }}
                      rules={[
                        {
                          validator: (_rule, value) =>
                            value == null ||
                          getFieldValue('minValue') == null ||
                          value >= getFieldValue('minValue')
                              ? Promise.resolve()
                              : Promise.reject(new Error('上限不得小于下限'))
                        }
                      ]}
                    >
                      <InputNumber
                        placeholder="不限则留空"
                        style={{ width: '100%' }}
                        stringMode={false}
                      />
                    </Form.Item>
                  </Space>
                ) : null
              }
            </Form.Item>
            <Form.Item name="description" label="描述">
              <TextArea rows={4} placeholder="请输入字段描述" />
            </Form.Item>
          </Form>
        </Modal>

        {/* 查看详情模态框 */}
        <Modal
          title="字段详情"
          open={isViewModalOpen}
          onCancel={() => setIsViewModalOpen(false)}
          footer={[
            <Button key="close" onClick={() => setIsViewModalOpen(false)}>关闭</Button>
          ]}
        >
          {currentField && (
            <Descriptions column={2}>
              <Descriptions.Item label="字段名称">{currentField.name}</Descriptions.Item>
              <Descriptions.Item label="字段类型">
                {fieldTypes.find(t => t.value === currentField.type)?.label || currentField.type}
              </Descriptions.Item>
              <Descriptions.Item label="长度">{currentField.length || '-'}</Descriptions.Item>
              <Descriptions.Item label="是否必填">{currentField.required ? '是' : '否'}</Descriptions.Item>
              <Descriptions.Item label="默认值">{currentField.defaultValue || '-'}</Descriptions.Item>
              <Descriptions.Item label="值域">
                {currentField.type === 'NUMBER'
                  ? currentField.minValue == null && currentField.maxValue == null
                    ? '未限制'
                    : `[${currentField.minValue == null ? '-∞' : currentField.minValue}, ${
                      currentField.maxValue == null ? '+∞' : currentField.maxValue
                    }]`
                  : '不适用'}
              </Descriptions.Item>
              <Descriptions.Item label="所属模型">
                {entityOptions.find(e => e.id === currentField.masterDataEntityId)?.name || '-'}
              </Descriptions.Item>
              <Descriptions.Item label="描述" span={2}>{currentField.description || '-'}</Descriptions.Item>
              <Descriptions.Item label="创建时间">{currentField.createdAt}</Descriptions.Item>
              <Descriptions.Item label="更新时间">{currentField.updatedAt}</Descriptions.Item>
            </Descriptions>
          )}
        </Modal>
      </div>
    </PageScaffold>
  
  );
};

export default FieldManagement;
