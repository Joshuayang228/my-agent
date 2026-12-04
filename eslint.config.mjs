import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'

/**
 * 面向真实 Bug 捕获的极简 ESLint 配置（不引入格式/风格噪音）。
 *
 * 背景：手工代码审查难以全面发现 React 闭包过期与漏 await 引发的静默异常/竞态。
 * 设计意图：仅开启高信噪比正确性规则（rules-of-hooks / exhaustive-deps / no-floating-promises / no-misused-promises），
 *          同时加载 tsconfig.json（渲染层）与 tsconfig.node.json（Electron 主进程）。
 * 关键约束：仅作为独立审计门禁（npm run audit:eslint），不阻断现有格式化习惯。
 */
export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'dist-electron/**',
      'node_modules/**',
      '_reference/**',
      '_archive/**',
      '__tests__/**',
      'evals/**',
      'scripts/**',
      'public/**',
      '*.config.*',
    ],
  },
  {
    files: ['src/**/*.{ts,tsx}', 'electron/main/**/*.ts'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        project: ['./tsconfig.json', './tsconfig.node.json'],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      '@typescript-eslint': tseslint.plugin,
      'react-hooks': reactHooks,
    },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@typescript-eslint/no-floating-promises': ['warn', { ignoreVoid: true, ignoreIIFE: true }],
      '@typescript-eslint/no-misused-promises': ['warn', { checksVoidReturn: { attributes: false } }],
    },
  },
)
