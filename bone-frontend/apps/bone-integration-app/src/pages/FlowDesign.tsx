import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Card, Button, Modal, Form, Input, message, Tabs, Select } from 'antd';
import { PlusOutlined, PlayCircleOutlined, EditOutlined, DeleteOutlined } from '@ant-design/icons';
import { Graph, Shape, type Node } from '@antv/x6';
import { Snapline } from '@antv/x6-plugin-snapline';
import { flowApi, connectorApi } from '../services/api';
import { normalizeTotal, resolveErrorMessage } from '@bone/shared-utils';
import { PageScaffold, AuthButton } from '@bone/ui';
import { BonePermissionCodes } from '@bone/shared-types';
import type { IntegrationFlow, CreateFlowReq, UpdateFlowReq, Connector } from '../types';

const { TextArea } = Input;
const { Option } = Select;

// 注册自定义节点
Shape.Rect.define({
  shape: 'custom-rect',
  width: 120,
  height: 60,
  attrs: {
    body: {
      fill: '#f5f5f5',
      stroke: '#d9d9d9',
      strokeWidth: 1,
    },
    label: {
      text: '节点',
      fill: '#333',
      fontSize: 12,
      textWrap: {
        width: -10,
        height: -10,
      },
    },
  },
});

export const FlowDesign: React.FC = () => {
  const [flows, setFlows] = useState<IntegrationFlow[]>([]);
  const [loading, setLoading] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [isEdit, setIsEdit] = useState(false);
  const [currentFlow, setCurrentFlow] = useState<IntegrationFlow | null>(null);
  const [form] = Form.useForm();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [total, setTotal] = useState(0);
  const [graph, setGraph] = useState<Graph | null>(null);
  const graphRef = useRef<HTMLDivElement>(null);
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [nodeConfigVisible, setNodeConfigVisible] = useState(false);
  const [editingNode, setEditingNode] = useState<Node | null>(null);
  const [nodeForm] = Form.useForm();
  // 流程名称/描述位于「流程信息」页签。antd Tabs 默认懒渲染未激活页签，
  // 若不强制渲染，form 实例永远连不上 Form 元素：validateFields() 会静默返回 {}，
  // 提交报文丢失 name → 后端 400「流程名称不能为空」，前端却只提示「操作失败」。
  // 这里改为受控 Tabs + 强制渲染，保证表单始终参与校验与取值。
  const [activeTab, setActiveTab] = useState('design');

  // 加载连接器列表（供节点配置面板绑定）
  useEffect(() => {
    connectorApi
      .getConnectors({ page: 1, size: 100 })
      .then((res) => setConnectors(res.data.records ?? []))
      .catch(() => setConnectors([]));
  }, []);

  const nodeTypes = [
    { value: 'START', label: '开始' },
    { value: 'END', label: '结束' },
    { value: 'HTTP', label: 'HTTP 请求' },
    { value: 'JDBC', label: '数据库操作（暂未支持执行）' },
    { value: 'FTP', label: 'FTP（暂未支持执行）' },
    { value: 'MQ', label: '消息队列（暂未支持执行）' },
    { value: 'TRANSFORM', label: '转换' },
    { value: 'DECISION', label: '条件分支' },
    { value: 'PARALLEL', label: '并行' },
    { value: 'SCRIPT', label: '脚本' },
    { value: 'LOG', label: '日志' },
    { value: 'WAIT', label: '等待' },
    { value: 'LOOP', label: '循环' },
  ];

  const fetchFlows = useCallback(async () => {
    setLoading(true);
    try {
      const response = await flowApi.getFlows({ page: page, size: pageSize });
      setFlows(response.data.records);
      setTotal(normalizeTotal(response.data.total));
    } catch {
      message.error('获取流程列表失败');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize]);

  useEffect(() => {
    void fetchFlows();
  }, [fetchFlows]);

  // 图实例只在挂载时创建一次，事件回调必须是稳定引用，否则 effect 依赖会随渲染抖动
  const openNodeConfig = useCallback(
    (node: Node) => {
      const data = (node.getData() ?? {}) as {
        id?: string;
        type?: string;
        config?: Record<string, unknown>;
      };
      setEditingNode(node);
      nodeForm.setFieldsValue({
        name: String(node.getAttrByPath('label/text') ?? ''),
        type: data.type ?? 'HTTP',
        connectorId: data.config?.connectorId ?? undefined,
        configJson: data.config ? JSON.stringify(data.config, null, 2) : '{}',
      });
      setNodeConfigVisible(true);
    },
    [nodeForm],
  );

  useEffect(() => {
    if (graphRef.current) {
      const newGraph = new Graph({
        container: graphRef.current,
        grid: { size: 10, visible: true },
        connecting: {
          router: { name: 'manhattan' },
          connector: { name: 'rounded' },
          anchor: { name: 'center' },
          allowBlank: false,
          snap: true,
        },
      });

      // 添加网格和对齐线插件
      newGraph.use(new Snapline());

      // 双击节点打开配置面板
      newGraph.on('node:dblclick', ({ node }) => {
        openNodeConfig(node);
      });

      setGraph(newGraph);

      return () => {
        newGraph.dispose();
      };
    }
  }, [openNodeConfig]);

  const handleAdd = () => {
    setIsEdit(false);
    setCurrentFlow(null);
    form.resetFields();
    setActiveTab('design');
    setModalVisible(true);
  };

  // ===== 节点配置面板 =====

  const saveNodeConfig = async () => {
    try {
      const values = await nodeForm.validateFields();
      if (!editingNode) return;
      const data = (editingNode.getData() ?? {}) as {
        id?: string;
        type?: string;
        config?: Record<string, unknown>;
      };
      const config: Record<string, unknown> = { ...(data.config ?? {}) };
      if (values.connectorId) {
        config.connectorId = values.connectorId;
      }
      try {
        const parsed = JSON.parse(values.configJson || '{}');
        Object.assign(config, parsed);
      } catch {
        // 忽略非法 JSON，保留已填写的字段
      }
      editingNode.setData({ ...data, type: values.type, config });
      editingNode.setAttrByPath('label/text', values.name);
      message.success('节点配置已保存');
      setNodeConfigVisible(false);
    } catch {
      // 校验未通过，保持打开
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!graph) return;
    const nodeType = e.dataTransfer.getData('nodeType') || 'HTTP';
    const nodeLabel = e.dataTransfer.getData('nodeLabel') || nodeType;
    const point = graph.clientToLocal({ x: e.clientX, y: e.clientY });
    const added = graph.addNode({
      shape: 'custom-rect',
      x: point.x - 60,
      y: point.y - 30,
      width: 120,
      height: 60,
      attrs: {
        label: { text: nodeLabel },
      },
      data: { id: undefined, type: nodeType, config: {} },
    });
    openNodeConfig(added);
  };

  const handleEdit = async (flow: IntegrationFlow) => {
    setIsEdit(true);
    setCurrentFlow(flow);
    form.setFieldsValue({
      name: flow.name,
      description: flow.description,
    });

    // 加载流程到画布
    if (graph) {
      graph.clearCells();

      // 添加节点
      // ⚠ 节点 ID 是雪花 ID（后端 Long→String 全局序列化），键必须是 string，
      // 否则 nodeMap.set(node.id, ...) 传不进去、连线映射整体失效。
      const nodeMap = new Map<string, string>();
      flow.nodes.forEach((node) => {
        const x6Node = graph.addNode({
          shape: 'custom-rect',
          x: node.positionX,
          y: node.positionY,
          width: 120,
          height: 60,
          attrs: {
            label: { text: node.name },
          },
          data: { id: node.id, type: node.type, config: node.config },
        });
        nodeMap.set(node.id, x6Node.id);
      });

      // 添加连接
      flow.connections.forEach((connection) => {
        const sourceId = nodeMap.get(connection.sourceNodeId);
        const targetId = nodeMap.get(connection.targetNodeId);
        if (sourceId && targetId) {
          graph.addEdge({
            source: sourceId,
            target: targetId,
            attrs: {
              label: { text: connection.condition || '' },
            },
            data: { id: connection.id, condition: connection.condition },
          });
        }
      });
    }

    setActiveTab('design');
    setModalVisible(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await flowApi.deleteFlow(id);
      message.success('删除成功');
      fetchFlows();
    } catch (error) {
      message.error('删除失败');
    }
  };

  const handleTest = async (id: string) => {
    try {
      const response = await flowApi.testFlow(id, { test: 'data' });
      if (response.data.success) {
        message.success('测试成功');
      } else {
        message.error(`测试失败: ${response.data.error ?? '未知错误'}`);
      }
    } catch (error) {
      message.error('测试失败');
    }
  };

  const handleActivate = async (id: string) => {
    try {
      await flowApi.activateFlow(id);
      message.success('激活成功');
      fetchFlows();
    } catch (error) {
      message.error('激活失败');
    }
  };

  const handleDeactivate = async (id: string) => {
    try {
      await flowApi.deactivateFlow(id);
      message.success('停用成功');
      fetchFlows();
    } catch (error) {
      message.error('停用失败');
    }
  };

  const handleSubmit = async () => {
    // name 由表单 required 规则保证非空，收窄为 string 以对齐 CreateFlowReq/UpdateFlowReq 契约；
    // description 非必填，缺省按空串下发（后端 description 可空）。
    let values: { name: string; description?: string };
    try {
      values = await form.validateFields();
    } catch (error) {
      // 校验失败：切到「流程信息」页签让用户看到标红字段，不要吞成「操作失败」
      setActiveTab('info');
      return;
    }

    try {
      // ★ 画布未就绪不能静默 return：用户点「确定」后既没有成功提示也没有失败提示、
      //   弹窗还不关，表现为最难的那种「点了没反应」。这里按「空画布」继续建流程
      //   （先落名称/描述，节点留到编辑时补画），并出声告知画布状态。
      if (!graph) {
        message.warning('流程画布尚未就绪，本次将创建空流程；节点可在创建后编辑补画');
      }

      // 从画布中获取节点和连接（画布未就绪时视为空图）
      const cells = graph ? graph.getCells() : [];
      const nodes = cells
        .filter((cell) => cell.isNode())
        .map((cell) => {
          const node = cell as Node;
          const pos = node.getPosition();
          const data = (node.getData() ?? {}) as {
            id?: string;
            type?: string;
            config?: Record<string, unknown>;
          };
          return {
            id: data.id,
            name: String(node.getAttrByPath('label/text') ?? ''),
            type: data.type ?? 'HTTP',
            config: data.config ?? {},
            positionX: pos.x,
            positionY: pos.y,
          };
        });

      const connections = cells
        .filter((cell) => cell.isEdge())
        .map((edge) => {
          // cells 为空时此 map 不执行；非空则 graph 必然已就绪，这里兜底避免 TS 判空
          if (!graph) return { id: edge.data.id, sourceNodeId: '', targetNodeId: '', condition: '' };
          const sourceNode = graph.getCellById(edge.getSourceCellId());
          const targetNode = graph.getCellById(edge.getTargetCellId());
          return {
            id: edge.data.id,
            sourceNodeId: sourceNode?.data.id,
            targetNodeId: targetNode?.data.id,
            condition: edge.data.condition || '',
          };
        });

      if (isEdit && currentFlow) {
        const updateData: UpdateFlowReq = {
          name: values.name,
          description: values.description ?? '',
          nodes: nodes.map((n) => ({
            id: n.id,
            name: n.name,
            type: n.type,
            config: n.config,
            positionX: n.positionX,
            positionY: n.positionY,
          })),
          connections,
        };
        await flowApi.updateFlow(currentFlow.id, updateData);
        message.success('更新成功');
      } else {
        const createData: CreateFlowReq = {
          name: values.name,
          description: values.description ?? '',
          nodes: nodes.map(({ name, type, config, positionX, positionY }) => ({
            name,
            type,
            config,
            positionX,
            positionY,
          })),
          connections: connections.map(({ sourceNodeId, targetNodeId, condition }) => ({
            sourceNodeId,
            targetNodeId,
            condition,
          })),
        };
        await flowApi.createFlow(createData);
        message.success('创建成功');
      }

      setModalVisible(false);
      fetchFlows();
    } catch (error) {
      message.error(resolveErrorMessage(error, '操作失败'));
    }
  };

  const columns = [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => (
        <span style={{ color: status === 'ACTIVE' ? '#52c41a' : '#ff4d4f' }}>
          {status === 'ACTIVE' ? '激活' : '停用'}
        </span>
      ),
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
    },
    {
      title: '操作',
      key: 'action',
      render: (_: unknown, record: IntegrationFlow) => (
        <div>
          <AuthButton
            code={BonePermissionCodes.INTEGRATION_FLOWS_WRITE}
            type="link"
            icon={<EditOutlined />}
            onClick={() => handleEdit(record)}
            style={{ marginRight: 8 }}
          >
            编辑
          </AuthButton>
          {/* 测试会真正跑一遍流程（触发节点执行），属执行类写操作，
              与「编辑流程」分权：INTEGRATION_EXECUTIONS_WRITE。 */}
          <AuthButton
            code={BonePermissionCodes.INTEGRATION_EXECUTIONS_WRITE}
            type="link"
            icon={<PlayCircleOutlined />}
            onClick={() => handleTest(record.id)}
            style={{ marginRight: 8 }}
          >
            测试
          </AuthButton>
          {record.status === 'ACTIVE' ? (
            <AuthButton
              code={BonePermissionCodes.INTEGRATION_FLOWS_WRITE}
              type="link"
              danger
              onClick={() => handleDeactivate(record.id)}
              style={{ marginRight: 8 }}
            >
              停用
            </AuthButton>
          ) : (
            <AuthButton
              code={BonePermissionCodes.INTEGRATION_FLOWS_WRITE}
              type="link"
              onClick={() => handleActivate(record.id)}
              style={{ marginRight: 8 }}
            >
              激活
            </AuthButton>
          )}
          <AuthButton
            code={BonePermissionCodes.INTEGRATION_FLOWS_WRITE}
            type="link"
            danger
            icon={<DeleteOutlined />}
            onClick={() => handleDelete(record.id)}
          >
            删除
          </AuthButton>
        </div>
      ),
    },
  ];

  return (

    <PageScaffold
      title="流程编排"
    >
      <div>
        <Card
          title="流程设计"
          extra={
            <AuthButton
              code={BonePermissionCodes.INTEGRATION_FLOWS_WRITE}
              type="primary"
              icon={<PlusOutlined />}
              onClick={handleAdd}
            >
            新建流程
            </AuthButton>
          }
        >
          <Table
            columns={columns}
            dataSource={flows}
            rowKey="id"
            loading={loading}
            pagination={{
              current: page,
              pageSize,
              total,
              onChange: (page) => setPage(page),
              onShowSizeChange: (_, size) => setPageSize(size),
            }}
          />
        </Card>

        <Modal
          title={isEdit ? '编辑流程' : '新建流程'}
          open={modalVisible}
          onCancel={() => setModalVisible(false)}
          width={1000}
          height={600}
          // 自定义 footer 才能给「确定」加门禁（antd 默认确定/取消按钮由 ModalContext 内部
          // 渲染，页面拿不到元素）。传数组时 antd 原样渲染、不做 cloneElement。
          footer={[
            <AuthButton
              key="ok"
              code={BonePermissionCodes.INTEGRATION_FLOWS_WRITE}
              type="primary"
              onClick={() => void handleSubmit()}
            >
            确定
            </AuthButton>,
            <Button key="cancel" onClick={() => setModalVisible(false)}>
            取消
            </Button>,
          ]}
        >
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            items={[
              {
                key: 'design',
                label: '流程设计',
                children: (
                  <div style={{ display: 'flex', height: 500 }}>
                    {/* 节点库 */}
                    <div style={{ width: 150, padding: 10, borderRight: '1px solid #e8e8e8' }}>
                      <h4 style={{ marginBottom: 16 }}>节点库</h4>
                      {nodeTypes.map((type) => (
                        <div
                          key={type.value}
                          style={{
                            padding: 8,
                            marginBottom: 8,
                            background: '#f0f2f5',
                            borderRadius: 4,
                            textAlign: 'center',
                            cursor: 'move',
                          }}
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('nodeType', type.value);
                            e.dataTransfer.setData('nodeLabel', type.label);
                          }}
                        >
                          {type.label}
                        </div>
                      ))}
                    </div>
                    {/* 画布 */}
                    <div
                      style={{ flex: 1, position: 'relative' }}
                      onDrop={handleDrop}
                      onDragOver={(e) => e.preventDefault()}
                    >
                      <div
                        ref={graphRef}
                        style={{ width: '100%', height: '100%', background: '#fff' }}
                      />
                    </div>
                  </div>
                ),
              },
              {
                key: 'info',
                label: '流程信息',
                forceRender: true,
                children: (
                  <Form form={form} layout="vertical">
                    <Form.Item
                      name="name"
                      label="流程名称"
                      rules={[{ required: true, message: '请输入流程名称' }]}
                    >
                      <Input placeholder="请输入流程名称" />
                    </Form.Item>
                    <Form.Item name="description" label="流程描述">
                      <TextArea rows={4} placeholder="请输入流程描述" />
                    </Form.Item>
                  </Form>
                ),
              },
            ]}
          />
        </Modal>

        {/* 节点配置面板 */}
        <Modal
          title="节点配置"
          open={nodeConfigVisible}
          onCancel={() => setNodeConfigVisible(false)}
          width={480}
          // 节点配置是流程编排的一部分（写入画布节点，随流程保存一并落库），
          // 故与流程维护同码。传footer 数组时 antd 原样渲染、不做 cloneElement。
          footer={[
            <AuthButton
              key="ok"
              code={BonePermissionCodes.INTEGRATION_FLOWS_WRITE}
              type="primary"
              onClick={() => void saveNodeConfig()}
            >
            确定
            </AuthButton>,
            <Button key="cancel" onClick={() => setNodeConfigVisible(false)}>
            取消
            </Button>,
          ]}
        >
          <Form form={nodeForm} layout="vertical">
            <Form.Item
              name="name"
              label="节点名称"
              rules={[{ required: true, message: '请输入节点名称' }]}
            >
              <Input placeholder="请输入节点名称" />
            </Form.Item>
            <Form.Item
              name="type"
              label="节点类型"
              rules={[{ required: true, message: '请选择节点类型' }]}
            >
              <Select placeholder="请选择节点类型">
                {nodeTypes.map((t) => (
                  <Option key={t.value} value={t.value}>
                    {t.label}
                  </Option>
                ))}
              </Select>
            </Form.Item>
            <Form.Item name="connectorId" label="绑定连接器（可选）">
              <Select placeholder="请选择要绑定的连接器" allowClear>
                {connectors.map((c) => (
                  <Option key={c.id} value={c.id}>
                    {c.name}（{c.type}）
                  </Option>
                ))}
              </Select>
            </Form.Item>
            <Form.Item name="configJson" label="节点参数（JSON）">
              <TextArea rows={6} placeholder='{"url": "https://example.com", "method": "POST"}' />
            </Form.Item>
          </Form>
        </Modal>
      </div>
    </PageScaffold>
  
  );
};

// 修复 Table 组件的导入
import { Table } from 'antd';
