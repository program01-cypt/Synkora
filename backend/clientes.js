
const express = require("express");
const router = express.Router();

const pool = require("./database");
const verificarToken = require("./auth");

// Campos que admitimos para crear y actualizar clientes.
const camposTexto = {
    nombre: 150,
    documento: 30,
    correo: 150,
    telefono: 25,
    direccion: 255
};

function normalizarCampo(valor, longitud, obligatorio = false) {
    if (valor === undefined || valor === null) {
        return obligatorio ? null : null;
    }

    if (typeof valor !== "string") {
        return undefined;
    }

    const texto = valor.trim();

    if (obligatorio && !texto) {
        return undefined;
    }

    if (texto.length > longitud) {
        return undefined;
    }

    return texto || null;
}

function correoValido(correo) {
    return correo === null ||
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo);
}

function idValido(valor) {
    const id = Number(valor);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// LISTAR CLIENTES DE LA EMPRESA AUTENTICADA
router.get("/", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;

        const [clientes] = await pool.execute(
            `SELECT id, empresa_id, nombre, documento,
                    correo, telefono, direccion, estado, creado_en
             FROM clientes
             WHERE empresa_id = ?
             ORDER BY nombre ASC, id DESC`,
            [empresaId]
        );

        return res.json({
            total: clientes.length,
            clientes
        });
    } catch (error) {
        console.error("Error al listar clientes:", error.message);

        return res.status(500).json({
            mensaje: "No se pudieron obtener los clientes"
        });
    }
});

// CONSULTAR UN CLIENTE
router.get("/:id", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;
        const clienteId = idValido(req.params.id);

        if (!clienteId) {
            return res.status(400).json({
                mensaje: "El identificador del cliente no es válido"
            });
        }

        const [clientes] = await pool.execute(
            `SELECT id, empresa_id, nombre, documento,
                    correo, telefono, direccion, estado, creado_en
             FROM clientes
             WHERE id = ? AND empresa_id = ?
             LIMIT 1`,
            [clienteId, empresaId]
        );

        if (clientes.length === 0) {
            return res.status(404).json({
                mensaje: "No se encontró el cliente"
            });
        }

        return res.json({ cliente: clientes[0] });
    } catch (error) {
        console.error("Error al consultar cliente:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo consultar el cliente"
        });
    }
});

// REGISTRAR UN CLIENTE
router.post("/", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;
        const datos = req.body;

        const nombre = normalizarCampo(
            datos.nombre,
            camposTexto.nombre,
            true
        );

        if (nombre === null || nombre === undefined) {
            return res.status(400).json({
                mensaje: "El nombre es obligatorio y debe tener hasta 150 caracteres"
            });
        }

        const cliente = {};

        for (const campo of [
            "documento",
            "correo",
            "telefono",
            "direccion"
        ]) {
            cliente[campo] = normalizarCampo(
                datos[campo],
                camposTexto[campo]
            );

            if (
                datos[campo] !== undefined &&
                datos[campo] !== null &&
                cliente[campo] === undefined
            ) {
                return res.status(400).json({
                    mensaje: `El campo ${campo} no es válido`
                });
            }
        }

        if (!correoValido(cliente.correo)) {
            return res.status(400).json({
                mensaje: "El correo electrónico no tiene un formato válido"
            });
        }

        const [resultado] = await pool.execute(
            `INSERT INTO clientes
                (empresa_id, nombre, documento, correo,
                 telefono, direccion)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                empresaId,
                nombre,
                cliente.documento,
                cliente.correo,
                cliente.telefono,
                cliente.direccion
            ]
        );

        const [nuevos] = await pool.execute(
            `SELECT id, empresa_id, nombre, documento,
                    correo, telefono, direccion, estado, creado_en
             FROM clientes
             WHERE id = ? AND empresa_id = ?`,
            [resultado.insertId, empresaId]
        );

        return res.status(201).json({
            mensaje: "Cliente registrado correctamente",
            cliente: nuevos[0]
        });
    } catch (error) {
        console.error("Error al registrar cliente:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo registrar el cliente"
        });
    }
});

// EDITAR LOS DATOS DE UN CLIENTE
router.put("/:id", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;
        const clienteId = idValido(req.params.id);
        const datos = req.body;

        if (!clienteId) {
            return res.status(400).json({
                mensaje: "El identificador del cliente no es válido"
            });
        }

        const permitidos = [
            "nombre",
            "documento",
            "correo",
            "telefono",
            "direccion"
        ];

        const campos = [];
        const valores = [];

        for (const campo of permitidos) {
            if (!Object.prototype.hasOwnProperty.call(datos, campo)) {
                continue;
            }

            const obligatorio = campo === "nombre";
            const valor = normalizarCampo(
                datos[campo],
                camposTexto[campo],
                obligatorio
            );

            if (valor === undefined || (obligatorio && valor === null)) {
                return res.status(400).json({
                    mensaje: `El campo ${campo} no es válido`
                });
            }

            if (campo === "correo" && !correoValido(valor)) {
                return res.status(400).json({
                    mensaje: "El correo electrónico no tiene un formato válido"
                });
            }

            campos.push(`${campo} = ?`);
            valores.push(valor);
        }

        if (campos.length === 0) {
            return res.status(400).json({
                mensaje: "No se enviaron campos válidos para actualizar"
            });
        }

        const [actuales] = await pool.execute(
            `SELECT id FROM clientes
             WHERE id = ? AND empresa_id = ?`,
            [clienteId, empresaId]
        );

        if (actuales.length === 0) {
            return res.status(404).json({
                mensaje: "No se encontró el cliente"
            });
        }

        valores.push(clienteId, empresaId);

        await pool.execute(
            `UPDATE clientes
             SET ${campos.join(", ")}
             WHERE id = ? AND empresa_id = ?`,
            valores
        );

        const [actualizados] = await pool.execute(
            `SELECT id, empresa_id, nombre, documento,
                    correo, telefono, direccion, estado, creado_en
             FROM clientes
             WHERE id = ? AND empresa_id = ?`,
            [clienteId, empresaId]
        );

        return res.json({
            mensaje: "Cliente actualizado correctamente",
            cliente: actualizados[0]
        });
    } catch (error) {
        console.error("Error al actualizar cliente:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo actualizar el cliente"
        });
    }
});

// ACTIVAR O DESACTIVAR UN CLIENTE
router.patch("/:id/estado", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;
        const clienteId = idValido(req.params.id);
        const { estado } = req.body;

        if (!clienteId) {
            return res.status(400).json({
                mensaje: "El identificador del cliente no es válido"
            });
        }

        if (!["activo", "inactivo"].includes(estado)) {
            return res.status(400).json({
                mensaje: "El estado debe ser activo o inactivo"
            });
        }

        const [resultado] = await pool.execute(
            `UPDATE clientes
             SET estado = ?
             WHERE id = ? AND empresa_id = ?`,
            [estado, clienteId, empresaId]
        );

        if (resultado.affectedRows === 0) {
            const [existentes] = await pool.execute(
                `SELECT id FROM clientes
                 WHERE id = ? AND empresa_id = ?`,
                [clienteId, empresaId]
            );

            if (existentes.length === 0) {
                return res.status(404).json({
                    mensaje: "No se encontró el cliente"
                });
            }
        }

        return res.json({
            mensaje: `Cliente ${estado === "activo" ? "activado" : "desactivado"} correctamente`,
            estado
        });
    } catch (error) {
        console.error("Error al cambiar estado del cliente:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo cambiar el estado del cliente"
        });
    }
});

module.exports = router;
