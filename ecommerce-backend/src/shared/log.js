// Los llamadores emiten eventos controlados, sin objetos de error ni datos de solicitud.
export function log(level, event) {
    const output = JSON.stringify({ timestamp: new Date().toISOString(), level, event });
    if (level === 'error') console.error(output);
    else console.log(output);
}
