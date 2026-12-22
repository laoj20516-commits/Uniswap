/**
 * 仓库内读取 Web / Storybook / Jest 中 `REACT_APP_*` 的**统一运行时装入口**。
 *
 * - 在 Storybook 预览中由 `__RUNTIME_REACT_APP_ENV__` 注入的值会优先于此处返回。
 * - 业务与共享包代码应通过 {@link readReactAppEnvVar} / {@link readReactAppEnvVarRequired} 读取，
 *   避免直接写 `process.env.REACT_APP_*`（易被 CRA/Babel 内联或漏注导致运行时 `undefined`）。
 *
 * @see 仓库根目录 `ENV_LAYERING_STANDARD.md`
 */
import { readReactAppEnvVar } from 'utilities/src/environment/env';
export { readReactAppEnvVar };
export function readReactAppEnvVarRequired(key, missingMessage) {
    const value = readReactAppEnvVar(key);
    if (value === undefined || value === '') {
        throw new Error(missingMessage);
    }
    return value;
}
//# sourceMappingURL=reactAppRuntimeEnv.js.map