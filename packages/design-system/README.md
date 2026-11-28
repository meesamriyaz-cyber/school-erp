# School ERP Design System

The shared design-system workspace is the source of truth for cross-platform visual foundations and reusable UI primitives.

## Package entry points

- `@school-erp/design-system`: public token API
- `@school-erp/design-system/tokens`: token API
- `@school-erp/design-system/tokens.json`: canonical token data
- `@school-erp/design-system/tokens.css`: generated web semantic CSS variables
- `@school-erp/design-system/web`: React DOM components
- `@school-erp/design-system/native`: React Native components
- `@school-erp/design-system/native/theme`: native theme context and hook

## Component inventory

### Web
- Button, Badge, Card, CardHeader, CardContent
- TextField
- PageTransition
- ThemeSwitcher presentation

### Native
- PrimaryButton
- SurfaceCard
- FormField
- StatusBadge
- AppScreen
- ThemeSwitcher
- ThemeContext and useTheme

## Platform strategy

Design decisions, token values, and component contracts are shared. Rendering components remain platform-specific:
- Web components use React DOM and accessible HTML semantics.
- Native components use React Native primitives and accessibility APIs.

Do not import web components into native screens or native components into web screens. Add a component to the appropriate platform adapter while keeping its API and visual behavior aligned with the shared contract.

## Token changes

Update `tokens.json` first, then regenerate the web stylesheet with `pnpm --filter @school-erp/design-system tokens:build`. Do not independently redefine brand, spacing, typography, radius, or motion values in application code.

## Migration policy

Existing application component paths are retained as thin compatibility facades while screens migrate. New shared UI work belongs in this package. Avoid changing business logic, data access, permissions, or workflow behavior as part of visual component migrations.
