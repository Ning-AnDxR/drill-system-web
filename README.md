# 调度演练系统 · 前端

Vue 3 + Element Plus + AntV G6/ECharts 实现的调度演练系统前端，配套后端为同仓库组的 [drill-system-server](https://github.com/Ning-AnDxR/drill-system-server)（Java / Spring Boot / 达梦数据库）。

## 在线预览（GitHub Pages）

<https://ning-andxr.github.io/drill-system-web/>

> ⚠️ Pages 上是**纯静态预览**：只能查看页面结构与交互，**登录及所有业务接口不可用**（前端通过相对路径 `/api` 调用后端，需要本地或服务器上的后端服务支撑）。完整功能请按下面步骤本地启动。

## 本地运行（完整功能）

### 1. 准备数据库（达梦 DM8/DM7）

- 本机实例 `localhost:5236`，业务账号与密码见后端仓库的应用配置
- 首次部署可导入发布包中的数据库导出文件（`.dmp`），参考发布包内的部署速查文档
- 注意：导出库按字符计长（LENGTH_IN_CHAR=1），本机建库请保持一致，避免中文长度溢出

### 2. 启动后端（drill-system-server）

```bash
cd ../drill-system-server

# 方式一：源码运行（默认 dev profile，读取 application-dev.yml）
mvn spring-boot:run

# 方式二：直接运行打包好的 jar
java -jar target/drill-system-server.jar
```

- 后端监听 `http://localhost:18002`
- `application-dev.yml` 中的数据库密码为 `ENC(v1:...)` 加密串，由配置主密钥解密
- 验证后端：<http://localhost:18002/api/health>

### 3. 启动前端

```bash
npm install
npm run dev
```

- 打开 <http://localhost:18001>
- 开发代理：`/api` → `http://localhost:18002`，可用环境变量 `VITE_PROXY_TARGET` 指向其他后端地址

## 构建

```bash
npm run build   # 产物输出到 dist/
```

## 部署

- **GitHub Pages**：push 到 `main` 自动触发 `.github/workflows/pages.yml` 构建部署（`--base=/drill-system-web/`）。线上仅静态预览
- **生产环境**：nginx 托管 `dist/` 静态资源，并将 `/api` 反向代理到后端 `18002` 端口
