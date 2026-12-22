/**
 * 仓库内读取 Web / Storybook / Jest 中 `REACT_APP_*` 的**统一运行时装入口**。
 *
 * - `__RUNTIME_REACT_APP_ENV__` 由 `apps/web/cracoNodeEnv.cjs` 的
 *   `buildRuntimeReactAppEnvDefineValue` / `applyReactAppEnvDefinePluginContract` 注入
 *  （CRA/craco 与 Storybook 同源），优先于 `process.env[key]`，保证动态键读取在浏览器 bundle 中可用。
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