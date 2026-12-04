# Análisis de calidad de UniShop V2

El análisis final del 3 de diciembre de 2026 aprobó el Quality Gate `Sonar way`. SonarQube registró 0 bugs, 0 vulnerabilidades y 74,7 % de cobertura global. La cobertura global del frontend fue 35,3 %.

## Alcance y entorno

Se analizaron React + Vite y Node.js + Express en un proyecto privado, con resultados separados por directorio. `sonar-project.properties` limita el análisis a `src` y `test` de ambos componentes y excluye dependencias, compilados, cobertura, archivos generados y configuraciones con credenciales. Las migraciones SQL y el contenido de las bases de datos quedan fuera del alcance de este análisis.

Se instaló SonarQube Community Build `26.11.0.134175` y SonarScanner CLI `8.5.0.16571` para el usuario local, desde los archivos ZIP oficiales. El servidor se ejecutó con Java 21 y H2 embebido para evaluación. El proyecto usa los perfiles `Sonar way core` para JS y CSS. El proyecto, los puertos del servicio y el token de análisis son locales. Las credenciales están en un directorio privado fuera de Git. [Instalación local](https://docs.sonarsource.com/sonarqube-community-build/try-out-sonarqube) · [SonarScanner CLI](https://docs.sonarsource.com/sonarqube-community-build/analyzing-source-code/scanners/sonarscanner)

- Rama Git y rama del proyecto SonarQube `desarrollo/unishop-v2`.
- Base del árbol analizado `bcddb86556a800cb8e06e4340bf1ad8eb1034601` más cambios locales de Fase 9. El scanner informó falta de información de autoría en archivos modificados o nuevos. Las métricas se refieren al árbol de trabajo analizado y el Quality Gate se interpreta según las líneas que la herramienta clasificó como nuevas.
- Análisis inicial `e0c7edbc-4034-49d4-8e12-9fb6ea863ecc` y análisis final `b530e0c5-9efb-460e-ad4e-afdcff6a7f6f`.
- El análisis de composición de dependencias no se ejecutó en SonarQube. Las cifras de seguridad provienen de las reglas de código y texto de Community Build.

## Mediciones de SonarQube

| Indicador global | Inicial | Final |
| --- | ---: | ---: |
| Quality Gate de SonarQube | OK, sin condiciones evaluadas | OK, 3 condiciones evaluadas |
| Bugs | 20 | 0 |
| Vulnerabilidades | 1 | 0 |
| Code smells | 23 | 18 |
| Hallazgos de fiabilidad en MQR | 41, D | 18, C |
| Hallazgos de seguridad en MQR | 1, D | 0, A |
| Hallazgos de mantenibilidad en MQR | 19, A | 17, A |
| Security Hotspots | 0 | 0 |
| Duplicación | 0,0 % | 0,0 % |
| Cobertura combinada | 74,6 % | 74,7 % |
| Cobertura de líneas | 69,8 % | 70,0 % |
| Cobertura de condiciones | 89,2 % | 89,3 % |
| Complejidad ciclomática | 4597 | 4613 |
| Complejidad cognitiva | 2373 | 2388 |
| Deuda técnica clásica | 160 min | 90 min |
| Esfuerzo de remediación de mantenibilidad MQR | 95 min | 85 min |

Los recuentos de bugs, vulnerabilidades y code smells corresponden a las categorías clásicas devueltas por la API. Las calificaciones y recuentos de MQR son distintos porque una incidencia puede afectar varias cualidades. Un `0` en bugs clásicos puede coexistir con hallazgos de fiabilidad MQR. [Modalidades y métricas de SonarQube](https://docs.sonarsource.com/sonarqube-community-build/user-guide/code-metrics/changing-modes)

| Componente | Cobertura inicial | Cobertura final | Cobertura final de líneas | Complejidad ciclomática final | Deuda clásica final |
| --- | ---: | ---: | ---: | ---: | ---: |
| Backend | 94,9 % | 95,0 % | 96,9 % | 1672 | 0 min |
| Frontend | 35,0 % | 35,3 % | 27,7 % | 2941 | 90 min |

El análisis final evaluó el código nuevo respecto al análisis inicial. Pasaron las condiciones de cobertura con 89,5 % frente al mínimo de 80 %, de duplicación con 0,0 % frente al máximo de 3 %, y de incidencias nuevas con 0 frente al máximo de 0. La API devolvió `ignoredConditions: false`. [Alcance del Quality Gate sobre código nuevo](https://docs.sonarsource.com/sonarqube-community-build/user-guide/about-new-code)

## Correcciones y pendientes

- Se cerró `S4790` al eliminar el cálculo de MD5 en cargas nuevas. El adaptador envía CRC32C para detectar daños en tránsito. La atestación HMAC v2 firma el tamaño y SHA-256, además de la identidad y metadatos del objeto. Una regresión comprueba la lectura con HMAC v1 de los objetos existentes. La comprobación del contrato de carga se hizo con el adaptador simulado. [Validación CRC32C en Cloud Storage](https://docs.cloud.google.com/storage/docs/data-validation)
- Se cerraron `S2871` y los dos `S3516` con un orden explícito para reservar SKU y ajustes pequeños en el reordenamiento de banners y la limpieza de imágenes. Se conservaron el orden de bloqueo, la protección de referencias compartidas y las generaciones.
- Se corrigieron los envíos de formularios, las promesas omitidas, los validadores de perfil y las expresiones que podían retroceder excesivamente en el cliente HTTP y los formularios de acceso.
- Quedan 18 incidencias clásicas de mantenibilidad, todas en el frontend y clasificadas como `MAJOR`. Incluyen 14 focos en tablas desplazables y gráficos, además de reglas sobre gestión de teclado, pestañas y el nombre de un control de pago. Se mantuvieron las paradas de teclado existentes para revisarlas con verificación de accesibilidad específica.
- El 35,3 % de cobertura del frontend refleja pruebas de módulos JavaScript. Las pruebas visuales de navegador no formaron parte de esta medición. Conviene ampliar las pruebas de interacción de React para cubrir el checkout y los formularios administrativos.

## Pruebas y reproducción

Pasaron 80 pruebas de backend y 41 de frontend. Las integraciones usaron un clúster PostgreSQL descartable con datos sintéticos, Firebase Auth Emulator local y Storage simulado. También pasaron ESLint y el build de Vite, la comprobación de sintaxis del código del backend y `git diff --check`. El backend no tiene scripts de lint ni build propios.

En la raíz del repositorio, `bash docs/production/generar-cobertura.sh frontend` genera la cobertura del frontend. `bash docs/production/generar-cobertura.sh backend` ejecuta las pruebas de backend sin servicios. Para reproducir la cobertura de integración, prepara los servicios descartables y proporciona las rutas de `ecommerce-backend/test/*/*.test.js` al generador. Las bases de las pruebas CMS deben reiniciarse entre suites. El generador escribe los archivos `coverage/lcov.info` y `coverage/tests.tap` por componente, con rutas LCOV relativas a la raíz para que el scanner pueda resolverlas. [Cobertura del ejecutor de Node.js](https://nodejs.org/download/release/latest-jod/docs/api/test.html#collecting-code-coverage) · [Importar LCOV en SonarQube](https://docs.sonarsource.com/sonarqube-community-build/analyzing-source-code/test-coverage/javascript-typescript-test-coverage)

Con el servidor local activo, ejecuta el scanner desde la raíz del repositorio usando `SONAR_HOST_URL=http://127.0.0.1:9000` y `SONAR_TOKEN` desde su almacenamiento privado. La página principal del proyecto muestra el Quality Gate. En «Measures» se pueden consultar cobertura, duplicación y complejidad por componente. [Panel local de UniShop V2](http://127.0.0.1:9000/dashboard?id=unishop-v2)
