# Guía de estilo de iconos — VigilaTeh

Fecha: 2026-10-12. Alcance: aplicación principal, rama refactor-v2-integral. La demo es un repositorio separado.

## Sistema de iconos

- Biblioteca base: `@mui/icons-material`, familia Outlined y glifos lineales equivalentes. No se introduce otra biblioteca.
- Navegación: `src/common/components/navigationIcons.jsx`, registro único para sidebar, bottom bar y destinos equivalentes en encabezados/ayuda. Incluye los ocho destinos y cerrar sesión.
- Custom de controles nativos: máscaras SVG en `src/map/control/MapControlStyles.jsx`. Se aplican a zoom, brújula y ubicación manteniendo sus handlers MapLibre.
- Custom de vehículos: `src/resources/icons/vehicles/v3/`, catálogo activo de 19 tipos. **No existe vehicles/v5 en este repo**. `_old/` es archivo histórico; no se usa para nuevos desarrollos.
- No hay un catálogo custom de menú en `src/resources/icons/`: esa carpeta contiene vehículos. No duplicar los glifos MUI en archivos SVG nuevos.

## Especificaciones

| Uso | Tamaño |
| --- | --- |
| Sidebar desktop | 20px |
| Bottom bar móvil y tablet | 24px |
| Body / botón de acción | 24px |
| Categorías de ayuda y modales compactos | 20px |
| Badges informativos | 16px |
| Ilustración de estado vacío | 48–72px, excepción explícita |

- Color de icono activo: `colors.primary`, **#1E88FF**.
- Color inactivo de navegación: `colors.muted`, **#64748B**.
- Selección: `colors.selected`, **#EBF4FF**. Fondo de ambas navegaciones: `colors.surface`, blanco. Texto activo oscuro para legibilidad.
- Body/controles: `colors.text`, **#0A192F**. Hover: `colors.background`, **#F5F7FA**.
- MUI utiliza contornos definidos por sus paths: no imponer `strokeWidth` ni dibujar un borde extra sobre el SVG.
- SVG custom de controles: `viewBox="0 0 24 24"`, stroke **1.5**, extremos y uniones redondeados. Color mediante máscara y `currentColor`.
- El icono es un glifo sin fondo propio; si requiere una base interna pequeña, radio4px. Botones del mapa: radio8px; grupos: radio12px.
- Botones del mapa:40×40px desktop,44×44px móvil; separación4px, sombra `shadows.md`. Mantener foco visible con outline azul2px.
- Un icono decorativo usa `aria-hidden="true"`. La acción lleva nombre accesible en el botón. Navegación activa: `aria-current="page"`; toggles: `aria-pressed`.

El tema heredado aún usa primario #0A76C4 en algunos formularios/tablas; se documenta como P2. No cambiarlo globalmente al añadir un icono. Las nuevas navegaciones y controles v2 usan los tokens anteriores.

## Uso

### Sidebar desktop

```jsx
import NavigationIcon, { navigationItems } from "./navigationIcons";

// Dentro del render del ítem; conservar permisos y traducciones existentes.
<IconButton
  aria-label={t(item.label)}
  aria-current={selected(item) ? "page" : undefined}
  onClick={() => navigate(item.href)}
>
  <NavigationIcon name={item.value} active={selected(item)} size={20} />
</IconButton>;
```

### Bottom bar móvil

```jsx
<BottomNavigationAction
  value={item.value}
  label={t(item.label)}
  aria-current={current === item.value ? "page" : undefined}
  icon={<NavigationIcon name={item.value} active={current === item.value} />}
  onClick={() => navigate(item.href)}
/>;
```

No importar por separado Map, Route o Logout en cada layout. Usar siempre el registro, incluyendo `name="logout"`. La barra mantiene scroll horizontal para que todos los destinos autorizados sean accesibles en375px.

### Botones de acción

```jsx
import EditOutlined from "@mui/icons-material/EditOutlined";
import { colors } from "../theme/v2/tokens";

<IconButton aria-label="Editar" onClick={onEdit}>
  <EditOutlined sx={{ fontSize: 24, color: colors.text }} />
</IconButton>;
```

Verificar el dibujo, no solo el nombre del módulo: en la versión instalada `ChatBubbleOutlined` es sólido; soporte usa `ChatBubbleOutlineOutlined`. `Pause` y `PauseOutlined`, o `TravelExplore` y `TravelExploreOutlined`, pueden compartir el mismo trazado.

### Controles del mapa

```jsx
import MapControlStyles, { mapControlButtonStyles } from "./MapControlStyles";
import { makeStyles } from "tss-react/mui";

const useStyles = makeStyles()(() => ({ button: mapControlButtonStyles }));
// Dentro del componente:
const { classes } = useStyles();

// El contenedor MapLibre debe llevar la clase vigila-map-controls.
<MapControlStyles />;
<IconButton
  aria-label="Mostrar rutas"
  aria-pressed={routesVisible}
  className={classes.button}
  onClick={toggleRoutes}
>
  <RouteOutlined />
</IconButton>;
```

mapControlButtonStyles es CSS para makeStyles/GlobalStyles; no pasarlo directamente a sx, que interpreta algunos números con la escala de spacing/radius del tema. MapActionToolbar registra un control MapLibre y usa un portal React: conservar ese contexto y el flujo del stack. No volver a posicionarlo fixed sobre los controles nativos. En móvil, el stack derecho y la barra de acciones distribuyen los botones en dos columnas. MapView y MirrorMap montan los mismos estilos; su alcance no afecta a mapas externos o controles fuera de la app.

## Excepciones semánticas

- Vehículos3D: catálogo v3 con color/tamaño del dispositivo; conservarlo tal como está.
- Alertas: rojo/ámbar según significado; la campana con alertas no es una selección de navegación.
- Marcas Apple/Android en información de sesiones: conservar su silueta reconocible.
- Checkbox, radio y select: conservar los glifos de estado del componente MUI; su relleno comunica selección, no una biblioteca distinta.
- Widget ayuda: FAB `?`, cambio a `×` y feedback 👍/👎 se conservan por especificación previa. Categorías y soporte usan glifos lineales.
- Escala, atribución y símbolos cartográficos informativos no son botones de navegación.

## Prohibiciones

- No mezclar variantes MUI rellenas o glifos custom de otro estilo en una misma familia de acciones sin una excepción documentada.
- No usar otra biblioteca de iconos sin justificación y actualización de esta guía.
- No duplicar el registro de navegación ni cambiar un solo layout de forma independiente.
- No alterar weight/tamaño/color sin revisar esta guía y la vista equivalente en otros tamaños.
- No recolorear alertas semánticas como si fueran ítems activos.
- No sustituir vehículos isométricos por iconos planos del menú.
- No eliminar nombres accesibles ni estados de foco para conseguir un aspecto visual.

## Verificación de cambios

Revisar375/768/1440px, activo/inactivo, hover/foco, permisos de admin/no-admin y scroll de la barra. Comprobar que el icono y el estado coincidan entre sidebar y bottom bar. Para mapas, comprobar también objetivos táctiles, solapamientos y acciones existentes. Ejecutar lint y build antes del commit. Inventario, casos P1 y pendientes P2/P3: `docs/ICONOS-AUDIT-20261012.md`.
