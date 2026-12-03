FROM node:22-alpine

WORKDIR /app

# 复制清单并安装依赖；tsx 用作生产运行时（MVP 直接解释执行 TypeScript）。
COPY package*.json ./
RUN npm install

COPY tsconfig.json ./
COPY src ./src

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

EXPOSE 3000

# 启动前请在运行容器时注入 DEEPSEEK_API_KEY / AMAP_KEY / QWEATHER_KEY / TRAVEL_ENCRYPTION_KEY。
CMD ["npm", "run", "start"]