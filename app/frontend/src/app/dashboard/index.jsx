import React from "react";
import { Card, Col, Row, Statistic } from "antd";
import {
  UserOutlined,
  TeamOutlined,
  SettingOutlined,
  CheckCircleOutlined
} from "@ant-design/icons";
import s from "./index.module.less";

/**
 * 通用仪表盘页面
 * 模板使用者可以基于此页面扩展自己的仪表盘内容
 */
const Dashboard = () => {
  const stats = [
    { title: "用户总数", value: 128, icon: <UserOutlined />, color: "#1890ff" },
    { title: "活跃用户", value: 93, icon: <TeamOutlined />, color: "#52c41a" },
    { title: "待处理任务", value: 7, icon: <SettingOutlined />, color: "#faad14" },
    { title: "已完成", value: 256, icon: <CheckCircleOutlined />, color: "#722ed1" }
  ];

  return (
    <div className={s.dashboard}>
      <h1 className={s.title}>仪表盘</h1>
      <Row gutter={[16, 16]}>
        {stats.map((item) => (
          <Col xs={24} sm={12} lg={6} key={item.title}>
            <Card hoverable className={s.card}>
              <Statistic
                title={item.title}
                value={item.value}
                prefix={<span style={{ color: item.color }}>{item.icon}</span>}
                valueStyle={{ color: item.color }}
              />
            </Card>
          </Col>
        ))}
      </Row>
      <Card className={s.welcomeCard} style={{ marginTop: 24 }}>
        <h2>欢迎使用模板系统</h2>
        <p>本系统基于 React + Express + MySQL 构建，提供了完整的登录认证、路由鉴权和基础布局。</p>
        <p>你可以在此模板基础上快速搭建业务系统。</p>
      </Card>
    </div>
  );
};

export default Dashboard;
