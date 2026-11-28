# School ERP Design System

The shared design-system workspace is the source of truth for cross-platform visual foundations.

## Package entry points

- `@school-erp/design-system`: public token API
- `@school-erp/design-system/tokens`: token API
- `@school-erp/design-system/tokens.json`: canonical token data
- `@school-erp/design-system/tokens.css`: web semantic CSS variables

## Platform strategy

Design decisions and token values are shared. Rendering components remain platform-specific:
- Web components use React DOM and accessible HTML semantics.
- Native components use React Native primitives and accessibility APIs.

Do not import web components into native screens or native components into web screens. Add a component to the appropriate platform adapter while keeping its API and visual behavior aligned with the shared contract.

## Token changes

Update `tokens.json` first, then regenerate the platform outputs with the design-system token generator. Do not independently redefine brand, spacing, typography, radius, or motion values in application code.
