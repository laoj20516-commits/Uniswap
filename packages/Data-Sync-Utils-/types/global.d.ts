export {}; // 确保是模块

declare global {
  interface GlobalThis {
    ENV_LOG_PRINTED?: boolean;
    LOCALHOST_ENV_PRINTED?: boolean;
    NODE_ENV_PRINTED_DEPLOY?: boolean;
    ADDRESS_CONFIG_ENV_PRINTED?: boolean;
    // 未来可以在这里扩展更多全局属性
  }
}