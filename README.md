# Gestión de Taller de Camiones

Aplicación web (React + Vite + Supabase) para administrar un taller de reparación de camiones.
Funciona en computadora, tablet y celular. Se publica en Vercel.

## Qué necesitas
- Una cuenta gratuita en Supabase (supabase.com)
- Una cuenta en Vercel (vercel.com)

## PASO A PASO

### 1. Crear el proyecto en Supabase
1. Entra a Supabase y crea un proyecto nuevo (guarda la contraseña de la base de datos).
2. Espera a que termine de crearse.

### 2. Crear la base de datos (se hace UNA sola vez)
1. En Supabase abre **SQL Editor** → **New query**.
2. Abre el archivo `supabase/01_esquema.sql` (ya incluye todas las mejoras), copia TODO su contenido, pégalo y pulsa **Run**.
   Debe terminar sin errores. Esto crea todas las tablas, los permisos y la carpeta privada
   de documentos (`documentos-taller`). **No necesitas crear el bucket a mano.**

### 3. Crear tu usuario administrador
1. En Supabase ve a **Authentication → Users → Add user → Create new user**.
2. Escribe tu correo y una contraseña, y marca **Auto Confirm User**. Pulsa crear.
3. Vuelve a **SQL Editor**, abre `supabase/02_administrador.sql`, cambia `tu-correo@ejemplo.com`
   por TU correo (el mismo que acabas de crear) y pulsa **Run**.

### 4. Permitir crear usuarios desde el programa
1. En Supabase ve a **Authentication → Sign In / Providers → Email**.
2. Desactiva **Confirm email** y guarda.
   (Así, los usuarios que crees desde el programa podrán entrar de inmediato.)

### 5. Copiar las dos claves
En Supabase ve a **Project Settings → API** y copia:
- **Project URL**
- **anon / public key** (la clave pública)

Abre el archivo `.env.example`, pega cada valor después del signo `=` y guárdalo con el nombre **`.env`**:

```
VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

No hay que tocar nada más del código. Nunca uses la clave `service_role`.

### 6. Publicar en Vercel
1. Sube el proyecto a Vercel (Add New → Project). Vercel detecta Vite automáticamente.
2. Antes de pulsar **Deploy**, abre **Environment Variables** y usa **Import .env**
   para cargar el archivo `.env` del paso 5 (o escribe las dos variables a mano).
3. Pulsa **Deploy**. Cuando termine, abre la dirección que te da Vercel e inicia sesión con tu correo de administrador.
4. Si cambias las variables más adelante, haz **Redeploy** para que tomen efecto.

## Datos del taller (informe PDF y menú)
Edita `src/lib/brand.ts`: nombre, subtítulo, teléfono, dirección y símbolo de moneda.

## Perfiles
- **Administrador:** todo (usuarios, órdenes, trabajos, asignaciones, repuestos, pagos, informes, reportes).
- **Recepcionista:** clientes, camiones y órdenes; consulta estados. No asigna, no cobra, no administra usuarios.
- **Técnico:** registra clientes y camiones; ve SOLO sus trabajos asignados, cambia su estado,
  anota observaciones/resultados y repuestos. No ve otras órdenes ni los trabajos de otros técnicos.
  Esto está protegido en la base de datos (RLS), no solo ocultando botones.

## Notas útiles
- Para cambiar la contraseña de un usuario: Supabase → Authentication → Users.
- Los registros no se borran: los usuarios se desactivan y las asignaciones retiradas conservan su historial.
- Las consultas de Supabase devuelven hasta 1000 filas por pantalla; suficiente para un taller, pero si llegas a ese volumen conviene agregar paginación.

## Instalar como aplicación (PWA)
La aplicación se puede instalar en computadora, tablet y celular con el icono de Volvo.
- **Chrome / Edge (computadora y Android):** abre la página y pulsa el botón **Instalar aplicación** del menú lateral,
  o el icono de instalar que aparece en la barra de direcciones (o Menú ⋮ > Instalar aplicación).
- **iPhone / iPad (Safari):** toca **Compartir** > **Agregar a pantalla de inicio**.
Los iconos están en `public/icons/`. Para cambiarlos, reemplaza esos archivos con el mismo nombre y tamaño.

## Si ya tenías el sistema instalado (actualización)
Ejecuta, en este orden y UNA vez cada uno, en Supabase > SQL Editor (no borran datos y se pueden repetir):
1. `supabase/04_mejoras.sql` (si todavía no lo habías ejecutado)
2. `supabase/05_mejoras_v3.sql`

## Reglas de cierre
- **Orden finalizada:** el técnico ya no puede reabrir ni agregar datos a sus trabajos; solo ve un resumen.
  No se pueden agregar trabajos a una orden finalizada.
- **Orden cerrada** (finalizada + cobrada por completo, es decir, pagos >= repuestos + costos por trabajo):
  nadie puede agregar ni modificar trabajos, repuestos, costos ni pagos. Solo se consulta el resumen.
- Cada línea escrita al crear trabajos es un trabajo independiente con su propio importe.
- **Reabrir una orden cerrada por emergencia:** solo desde Supabase > SQL Editor (la aplicación no lo permite):
  `update public.work_orders set status = 'en_reparacion' where order_number = 123;`  (cambia 123 por el número de la orden)

## Usuarios sin correo
Desde el menú **Usuarios > Crear usuario** solo se piden nombre, usuario, contraseña, rol y especialidad.
La persona entra escribiendo su usuario (por ejemplo `juan.perez`) y su contraseña.
Internamente se guarda como `usuario@taller.local` (no es un correo real y no recibe mensajes).
Si alguien olvida su contraseña: Usuarios > Editar > Nueva contraseña.
Los administradores que ya existen siguen entrando con su correo.

## Trabajos
- Al crear trabajos, cada línea es un trabajo independiente y puedes elegir el técnico de cada uno (o uno para todos).
- Un trabajo se puede eliminar mientras no tenga técnicos asignados (si quitaste a todos, el botón Eliminar vuelve a aparecer) y no tenga repuestos. Al eliminarlo se borra también el historial de los técnicos que fueron quitados.
- El informe PDF muestra solo a los técnicos que siguen asignados; los que fueron quitados de un trabajo no aparecen.
- En Repuestos, el botón **+ Cantidad** suma unidades a un repuesto ya registrado.
