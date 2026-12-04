# Patrones y SOLID: evidencia del código actual

La revisión es estructural: JavaScript no declara interfaces nominales y no todos los patrones GoF necesitan una clase por rol. Los cinco patrones confirmados abajo describen mecanismos existentes; se señala donde el diseño es intencionalmente sencillo.

## Patrones confirmados

| Patrón | Problema y solución real | Evidencia |
| --- | --- | --- |
| Repository | Aislar SQL y parámetros del caso de uso. | `createOrderRepository` en `ecommerce-backend/src/modules/pedidos/order.repository.js`; `createPurchaseRepository` en `.../compra/compra.repository.js`. |
| Adapter | Adaptar la API del proveedor de Storage al contrato de objetos que consume el módulo. | `createFirebaseImageStorage` en `ecommerce-backend/src/integrations/firebaseImageStorage.js`; `image.service.js` consume `stat/put/read/remove/list` y admite adaptador simulado. |
| Strategy (registro de estrategias) | Elegir la interpretación de un intento de pago por método, sin acoplar la transacción a cada etiqueta. Hoy las tres estrategias comparten la regla de aprobación/rechazo; no hay integración con procesadores reales. | `paymentStrategies` y `methods` en `ecommerce-backend/src/modules/pedidos/order.service.js` y `order-policy.js`. |
| State (tabla de transición) | Impedir estados de pedido inválidos, diferenciando delivery/recojo y actor cliente/administrador. Es un modelo tabular de estado, no una jerarquía de clases por estado. | `allowedTransitions` en `ecommerce-backend/src/modules/pedidos/order-policy.js`; las transiciones se aplican dentro de transacción en `order.service.js`. |
| Facade | Ofrecer operaciones de compra de alto nivel y coordinar cotización, cupón, pedido, pago, inventario, historial y notificaciones. | `createOrderService` en `ecommerce-backend/src/modules/pedidos/order.service.js`; consumidores HTTP no componen repositorios entre sí. |
| Factory function / composición | Construir servicios/repositorios con dependencias explícitas y permitir dobles en pruebas. No es una Factory Method basada en subclases. | `createApp`, `createOrderService`, `createOrderRepository`, `createFirebaseImageStorage`; configuración raíz en `src/app.js`. |

`Observer` no se atribuye: las notificaciones comerciales se insertan explícitamente dentro de la misma transacción del pedido. No hay suscripción desacoplada a eventos.

## Fragmentos representativos

Los extractos son pequeños y corresponden al código actual; no representan el módulo completo.

**Repository — `ecommerce-backend/src/modules/compra/compra.repository.js`:** recibe el cliente de base de datos y parametriza la lectura.

```js
const one = async (sql, params) => (await db.query(sql,params)).rows[0];
```

**Adapter — `ecommerce-backend/src/integrations/firebaseImageStorage.js`:** traduce métodos del contrato de imágenes a solicitudes al bucket.

```js
return {
    stat(key, generation) {
        return send(itemUrl(key, generation ? { generation } : {}), undefined, (res) => res.json(), [404]);
    },
    remove(key, generation) {
        return send(itemUrl(key, { generation, ifGenerationMatch: generation }), { method: 'DELETE' }, () => true, [404]);
    },
};
```

**Strategy — `ecommerce-backend/src/modules/pedidos/order.service.js`:** selecciona una política de resultado por método simulado.

```js
const paymentStrategies = new Map(methods.map((method) => [method, (approved) => ({
  method, state: approved ? 'APROBADO' : 'RECHAZADO',
})]));
```

**State — `ecommerce-backend/src/modules/pedidos/order-policy.js`:** calcula transiciones permitidas según estado, entrega y actor.

```js
if (state === 'PREPARANDO') return [delivery === 'DELIVERY' ? 'ENVIADO' : 'LISTO_PARA_RECOJO'];
```

**Facade — `ecommerce-backend/src/modules/pedidos/order.service.js`:** `createOrderService` presenta operaciones de alto nivel y coordina cotización, pedido, pago e inventario detrás de una API de servicio.

```js
return {
    quote(user,input) {
        requireSimulation();
        return withTransaction(pool, (db) => calculate(db,user,input));
    },
};
```

**Factory function / composición — `ecommerce-backend/src/app.js`:** construye Express con dependencias provistas por el punto de composición.

```js
app.use('/api/v1', orderRoutes(database, verifyToken, cmsCommercialEnabled, checkout));
```

## Evidencia SOLID y límites

- **S — responsabilidad única:** rutas/controladores validan y traducen HTTP; servicios aplican reglas; repositorios ejecutan SQL; adaptadores convierten filas/DTO o hablan con proveedores. Los módulos de inventario, cupones y pedidos tienen fronteras separadas.
- **O — abierto/cerrado:** la importación masiva añade un coordinador y reutiliza la creación de producto y el movimiento de inventario sin duplicar las reglas de stock. El contrato para Storage permite alternar Firebase y simulación. Los cambios siguen requiriendo edición explícita del registro de rutas.
- **L — sustitución de Liskov:** los dobles usados en pruebas implementan las operaciones concretas requeridas por servicios/adaptadores. No hay interfaces TypeScript que lo comprueben estáticamente; las pruebas contractuales son la evidencia y deben ampliarse si se añade otro proveedor.
- **I — segregación de interfaces:** los módulos usan contratos pequeños por dominio (p. ej., Storage `stat/put/read/remove/list`); algunos repositorios exponen grupos amplios de lecturas/escrituras del mismo agregado. No hay una interfaz global de persistencia; dividirlas sólo cuando un consumidor necesite un subconjunto estable.
- **D — inversión de dependencias:** casos de uso reciben pool/fábricas/repositorios/adaptadores por argumentos; las rutas no crean una conexión concreta y las pruebas pasan pool y servicios aislados. La composición final depende de Express y PostgreSQL en `src/app.js`/`server.js`.

La calificación es “evidencia práctica con límites”, no una certificación automática. La ausencia de interfaces nominales y de contratos estáticos es una limitación para L e I.

## UML compacto de patrones

```mermaid
classDiagram
  class OrderRoutes
  class OrderServiceFacade
  class OrderRepository
  class PurchaseRepository
  class InventoryRepository
  class PaymentStrategyRegistry
  class OrderStatePolicy
  class FirebaseStorageAdapter
  class StoragePort
  OrderRoutes --> OrderServiceFacade
  OrderServiceFacade --> OrderRepository
  OrderServiceFacade --> PurchaseRepository
  OrderServiceFacade --> InventoryRepository
  OrderServiceFacade --> PaymentStrategyRegistry
  OrderServiceFacade --> OrderStatePolicy
  FirebaseStorageAdapter ..|> StoragePort
```
