# Perfil «Personal de campo» y pestaña «Validación de campo»

Fecha: 17 de noviembre de 2026. Cambio sobre la versión 2.0 (base compartida cifrada).

## Qué hace

Se agrega un perfil de cuenta para el personal de campo. Al ingresar, esas cuentas **solo ven la pestaña «Validación de campo»**. Las cuentas actuales (administradoras) siguen viendo todo y además tienen la nueva pestaña.

La pestaña tiene cuatro consultas:

| Consulta | Qué muestra |
|---|---|
| **Beneficiario** (documento y, opcionalmente, una dirección a verificar) | Nombre, colegio, sede y localidad. Dirección SIMAT (matrícula), dirección del beneficio y barrio. Comparación con la dirección indicada. Si ya tiene visita atendida (fecha, sticker, vínculo de quien recibió y si coincide con el responsable registrado). Hermanos. Responsable y teléfonos registrados. Visitas registradas en el consolidado. |
| **Visita por sticker** | Las visitas con ese sticker y su resultado. |
| **Mis visitas** (rango de fechas) | Las visitas registradas con el usuario verificador de la cuenta, con totales por resultado. Solo aparece si la cuenta tiene verificador configurado. |
| **Por responsable** (documento del responsable) | Los beneficiarios a cargo de esa persona y si cada uno ya tiene visita atendida. |

Reglas aplicadas:

- **Identidad por PER_ID.** Si el beneficiario cambió de documento entre ciclos, se reconocen sus documentos anteriores y sus visitas registradas con ellos.
- **Ficha más reciente.** Se usa la del ciclo más alto cargado.
- **Hermanos.** Son los beneficiarios cuya ficha más reciente tiene el mismo documento de responsable. No se agrupan documentos vacíos, en cero o de menos de 5 dígitos.
- **Visita atendida.** Es la última visita con «Tipo de Visita» = Atendida. Para decir si la recibió el responsable registrado, el nombre de quien recibió debe compartir al menos dos palabras con el nombre del responsable. Si coincide solo en parte, se informa «no se puede confirmar».
- **Comparación de direcciones.** Usa las mismas reglas del asistente de campo. Se probó contra las 25.401 direcciones del consolidado del 01/11/2026.
  - No cuentan como diferencia las abreviaturas, la puntuación ni las tildes.
  - Siempre cuentan como diferencia los números, las letras, BIS, SUR/ESTE y los complementos (torre, apartamento, casa…).
- **Teléfonos.** Se presentan como «teléfono registrado»; su vigencia no está confirmada.

## Qué no recibe el personal de campo

El servidor responde a estas cuentas solo con lo de la tabla anterior. **No reciben** liquidación, días, valores ni pagos, recomendación PAGAR/NO PAGAR, georreferenciación, distancia ni observaciones de la visita.

Si una cuenta de campo intenta llamar al tablero, a la consulta por documento, a Visitas IED, a los metadatos o a la carga de archivos, el servidor responde 403 **antes de leer la base**. Ocultar las pestañas es solo comodidad: el control real está en el servidor (`functions/security.cjs`, `ACCIONES`).

## Pasos para ponerlo en marcha

### 1. Crear las cuentas de campo

Agregue cada cuenta en `functions/access.json` con `"rol": "campo"`. `verificador` es opcional: es el valor de la columna USUARIO VERIFICADOR del consolidado y habilita «Mis visitas».

```json
{
  "correo.admin@scain.co": {"upload": true},
  "persona.campo@scain.co": {"rol": "campo", "verificador": "APEREZ"}
}
```

Luego ejecute el script de siempre. Solo crea las cuentas que aún no existen:

```powershell
.\scripts\Crear-Usuarios.ps1
```

Cada persona debe verificar su correo y cambiar la contraseña inicial antes de consultar, igual que las cuentas actuales.

### 2. Construir, probar y desplegar

```powershell
npm.cmd run check
Push-Location sitio_firebase
firebase deploy --only 'functions:ste-secure' --project ste2026-app
firebase deploy --only hosting --project ste2026-app
Pop-Location
```

`npm.cmd run build` ahora copia `functions/` a `sitio_firebase/functions/`, que es la carpeta que se despliega. Antes había que copiarla a mano. La verificación previa a publicar bloquea el despliegue si las dos copias no coinciden.

### 3. Volver a cargar los archivos

Las direcciones, el PER_ID, el responsable, los teléfonos y quién recibió la visita son campos nuevos en la base cifrada. **Después de desplegar**, un administrador debe volver a cargar desde «Datos cargados / actualizar»:

- las liquidaciones de cada ciclo, y
- el consolidado de visitas.

Mientras no se recarguen, la ficha avisa que faltan direcciones y teléfonos.

## Decisiones abiertas

- **Alcance de la consulta.** Una cuenta de campo puede consultar cualquier documento, igual que hoy las cuentas administradoras. La protección está en las cuotas: 300 consultas al día y 30 por minuto por cuenta. Si se requiere que cada persona vea solo sus casos asignados, hace falta una lista de asignaciones.
- **El repositorio de GitHub es público.** `access.json` incluye los correos autorizados. Con las cuentas de campo, la lista crecerá. Considere volver privado el repositorio `hfmora1989-hub/STE`.

## Archivos

- Nuevos:
  - `src/campo.js`: interfaz.
  - `src/direcciones.js`: comparación de direcciones y nombres.
  - `test/campo.test.cjs`, `test/direcciones.test.cjs`: pruebas.
- Modificados:
  - `functions/security.cjs`: perfiles y acciones permitidas.
  - `functions/handler.cjs`: control por perfil y auditoría.
  - `functions/data.cjs`: las cuatro consultas de campo.
  - `src/extract.js`: columnas nuevas de liquidación y visitas.
  - `src/template.html`, `src/styles.css`, `src/app.js`, `src/secure.js`: pestaña y perfil.
  - `scripts/build.cjs`, `scripts/verify.cjs`: sincronización y control de la API desplegada.
  - `scripts/Crear-Usuarios.ps1`: texto.
  - `test/security.test.cjs`.
