const profileColumns = `u.id_usuario, u.nombre_completo, u.email, u.telefono,
                              u.estado, u.fecha_registro, u.fecha_actualizacion, r.nombre AS rol`;

export function createUserRepository(database) {
    return {
        async findByUid(uid) {
            const { rows } = await database.query(
                `SELECT ${profileColumns}
                 FROM public.usuarios AS u JOIN public.roles AS r ON r.id_rol = u.id_rol
                 WHERE u.firebase_uid = $1`,
                [uid],
            );
            return rows[0];
        },

        async insert({ uid, email, name }) {
            const result = await database.query(
                `INSERT INTO public.usuarios (firebase_uid, email, nombre_completo)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (firebase_uid) DO NOTHING`,
                [uid, email, name],
            );
            return result.rowCount === 1;
        },

        async updateProfile(uid, profile) {
            const { rows } = await database.query(
                `UPDATE public.usuarios AS u
                 SET nombre_completo = COALESCE($2, u.nombre_completo),
                     telefono = CASE WHEN $3::boolean THEN $4 ELSE u.telefono END
                 FROM public.roles AS r
                 WHERE u.firebase_uid = $1 AND u.estado AND r.id_rol = u.id_rol
                 RETURNING ${profileColumns}`,
                [uid, profile.nombre_completo ?? null, Object.hasOwn(profile, 'telefono'), profile.telefono ?? null],
            );
            return rows[0];
        },
    };
}
