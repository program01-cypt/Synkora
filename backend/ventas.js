
const express = require("express");
const router = express.Router();

const pool = require("./database");
const verificarToken = require("./auth");

// Obtener productos disponibles para vender.
router.get("/productos", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;

        const [productos] = await pool.execute(
            `SELECT id, nombre, codigo, precio_venta, stock
             FROM productos
             WHERE empresa_id = ?
               AND estado = 'activo'
               AND stock > 0
             ORDER BY nombre ASC`,
            [empresaId]
        );

        return res.json({ productos });
    } catch (error) {
        console.error("Error al obtener productos para ventas:", error.message);
        return res.status(500).json({
            mensaje: "No se pudieron obtener los productos"
        });
    }
});

// Registrar una venta.
router.post("/", verificarToken, async (req, res) => {
    const empresaId = req.usuario.empresa_id;
    const usuarioId = req.usuario.id;

    const {
        cliente_id,
        cliente_nombre,
        cliente_documento,
        cliente_correo,
        cliente_telefono,
        cliente_direccion,
        metodo_pago,
        descuento,
        productos
    } = req.body;

    if (!Array.isArray(productos) || productos.length === 0) {
        return res.status(400).json({
            mensaje: "Agrega al menos un producto a la venta"
        });
    }

    const metodosPago = ["efectivo", "tarjeta", "transferencia", "otro"];

    if (!metodosPago.includes(metodo_pago)) {
        return res.status(400).json({
            mensaje: "El método de pago no es válido"
        });
    }

    let nombreCliente = cliente_nombre == null
        ? null
        : String(cliente_nombre).trim() || null;

    const documentoCliente = cliente_documento == null
        ? null
        : String(cliente_documento).trim() || null;

    const correoCliente = cliente_correo == null
        ? null
        : String(cliente_correo).trim() || null;

    const telefonoCliente = cliente_telefono == null
        ? null
        : String(cliente_telefono).trim() || null;

    const direccionCliente = cliente_direccion == null
        ? null
        : String(cliente_direccion).trim() || null;

    const clienteId = cliente_id == null || cliente_id === ""
        ? null
        : Number(cliente_id);

    if (
        clienteId !== null &&
        (!Number.isSafeInteger(clienteId) || clienteId <= 0)
    ) {
        return res.status(400).json({
            mensaje: "El cliente seleccionado no es válido"
        });
    }

    if (nombreCliente && nombreCliente.length > 150) {
        return res.status(400).json({
            mensaje: "El nombre no puede superar 150 caracteres"
        });
    }

    if (
        (documentoCliente && documentoCliente.length > 30) ||
        (correoCliente && correoCliente.length > 150) ||
        (telefonoCliente && telefonoCliente.length > 25) ||
        (direccionCliente && direccionCliente.length > 255)
    ) {
        return res.status(400).json({
            mensaje: "Uno de los datos del cliente supera la longitud permitida"
        });
    }

    if (
        correoCliente &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correoCliente)
    ) {
        return res.status(400).json({
            mensaje: "Ingresa un correo electrónico válido"
        });
    }

    if (!nombreCliente && !clienteId && (
        documentoCliente || correoCliente ||
        telefonoCliente || direccionCliente
    )) {
        return res.status(400).json({
            mensaje: "Ingresa el nombre del cliente"
        });
    }

    const descuentoNumero = Number(descuento ?? 0);

    if (
        !Number.isFinite(descuentoNumero) ||
        descuentoNumero < 0 ||
        !Number.isSafeInteger(Math.round(descuentoNumero * 100))
    ) {
        return res.status(400).json({
            mensaje: "El descuento no es válido"
        });
    }

    // Validar y consolidar productos repetidos.
    const cantidades = new Map();

    for (const item of productos) {
        const id = Number(item.producto_id);
        const cantidad = Number(item.cantidad);

        if (
            !Number.isSafeInteger(id) || id <= 0 ||
            !Number.isSafeInteger(cantidad) || cantidad <= 0
        ) {
            return res.status(400).json({
                mensaje: "Hay productos o cantidades no válidos"
            });
        }

        const acumulada = (cantidades.get(id) || 0) + cantidad;

        if (!Number.isSafeInteger(acumulada)) {
            return res.status(400).json({
                mensaje: "La cantidad solicitada es demasiado grande"
            });
        }

        cantidades.set(id, acumulada);
    }

    const conexion = await pool.getConnection();

    try {
        await conexion.beginTransaction();

        let clienteGuardado = null;

        // Caso A: se seleccionó un cliente existente.
        if (clienteId !== null) {
            const [filasCliente] = await conexion.execute(
                `SELECT id, nombre, documento, correo, telefono, direccion
                 FROM clientes
                 WHERE id = ?
                   AND empresa_id = ?
                   AND estado = 'activo'
                 FOR UPDATE`,
                [clienteId, empresaId]
            );

            if (filasCliente.length === 0) {
                throw Object.assign(
                    new Error("El cliente seleccionado no existe o está inactivo"),
                    { status: 400 }
                );
            }

            const clienteActual = filasCliente[0];

            nombreCliente = nombreCliente || clienteActual.nombre;

            await conexion.execute(
                `UPDATE clientes
                 SET nombre = ?,
                     documento = COALESCE(?, documento),
                     correo = COALESCE(?, correo),
                     telefono = COALESCE(?, telefono),
                     direccion = COALESCE(?, direccion)
                 WHERE id = ? AND empresa_id = ?`,
                [
                    nombreCliente,
                    documentoCliente,
                    correoCliente,
                    telefonoCliente,
                    direccionCliente,
                    clienteId,
                    empresaId
                ]
            );

            clienteGuardado = clienteId;
        } else if (nombreCliente) {
            // Caso B: cliente nuevo. Buscar por DNI cuando se proporciona.
            let filasCliente = [];

            if (documentoCliente) {
                [filasCliente] = await conexion.execute(
                    `SELECT id, nombre
                     FROM clientes
                     WHERE empresa_id = ? AND documento = ?
                     LIMIT 1
                     FOR UPDATE`,
                    [empresaId, documentoCliente]
                );
            } else {
                // Sin DNI, reutilizar coincidencia exacta de nombre.
                [filasCliente] = await conexion.execute(
                    `SELECT id, nombre
                     FROM clientes
                     WHERE empresa_id = ?
                       AND LOWER(TRIM(nombre)) = LOWER(TRIM(?))
                     LIMIT 1
                     FOR UPDATE`,
                    [empresaId, nombreCliente]
                );
            }

            if (filasCliente.length > 0) {
                clienteGuardado = filasCliente[0].id;

                await conexion.execute(
                    `UPDATE clientes
                     SET nombre = ?,
                         documento = COALESCE(?, documento),
                         correo = COALESCE(?, correo),
                         telefono = COALESCE(?, telefono),
                         direccion = COALESCE(?, direccion),
                         estado = 'activo'
                     WHERE id = ? AND empresa_id = ?`,
                    [
                        nombreCliente,
                        documentoCliente,
                        correoCliente,
                        telefonoCliente,
                        direccionCliente,
                        clienteGuardado,
                        empresaId
                    ]
                );
            } else {
                const [resultadoCliente] = await conexion.execute(
                    `INSERT INTO clientes
                        (empresa_id, nombre, documento, correo, telefono, direccion)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [
                        empresaId,
                        nombreCliente,
                        documentoCliente,
                        correoCliente,
                        telefonoCliente,
                        direccionCliente
                    ]
                );

                clienteGuardado = resultadoCliente.insertId;
            }
        }

        const ids = [...cantidades.keys()].sort((a, b) => a - b);
        const itemsVenta = [];
        let subtotalCentimos = 0;

        // Bloquear productos y validar stock dentro de la transacción.
        for (const productoId of ids) {
            const cantidad = cantidades.get(productoId);

            const [filas] = await conexion.execute(
                `SELECT id, nombre, precio_venta, stock
                 FROM productos
                 WHERE id = ?
                   AND empresa_id = ?
                   AND estado = 'activo'
                 FOR UPDATE`,
                [productoId, empresaId]
            );

            if (filas.length === 0) {
                throw Object.assign(
                    new Error("Uno de los productos no existe o está inactivo"),
                    { status: 400 }
                );
            }

            const producto = filas[0];

            if (Number(producto.stock) < cantidad) {
                throw Object.assign(
                    new Error(
                        `Stock insuficiente para "${producto.nombre}". Disponible: ${producto.stock}`
                    ),
                    { status: 409 }
                );
            }

            const precio = Number(producto.precio_venta);

            if (!Number.isFinite(precio) || precio < 0) {
                throw Object.assign(
                    new Error("El precio de un producto no es válido"),
                    { status: 400 }
                );
            }

            const precioCentimos = Math.round(precio * 100);

            if (Math.abs(precio * 100 - precioCentimos) > 0.000001) {
                throw Object.assign(
                    new Error("Un producto tiene un precio con precisión no válida"),
                    { status: 400 }
                );
            }

            const importeCentimos = precioCentimos * cantidad;

            if (
                !Number.isSafeInteger(importeCentimos) ||
                !Number.isSafeInteger(subtotalCentimos + importeCentimos)
            ) {
                throw Object.assign(
                    new Error("El importe de la venta es demasiado grande"),
                    { status: 400 }
                );
            }

            subtotalCentimos += importeCentimos;

            itemsVenta.push({
                producto_id: producto.id,
                nombre: producto.nombre,
                cantidad,
                precio_unitario: precioCentimos / 100
            });
        }

        const descuentoCentimos = Math.round(descuentoNumero * 100);

        if (descuentoCentimos > subtotalCentimos) {
            throw Object.assign(
                new Error("El descuento no puede superar el subtotal"),
                { status: 400 }
            );
        }

        const subtotal = subtotalCentimos / 100;
        const descuentoFinal = descuentoCentimos / 100;
        const total = (subtotalCentimos - descuentoCentimos) / 100;

        let numeroVenta;
        let ventaId;

        for (let intento = 0; intento < 5; intento++) {
            numeroVenta =
                `V-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;

            try {
                const [resultado] = await conexion.execute(
                    `INSERT INTO ventas
                        (empresa_id, usuario_id, numero_venta,
                         cliente_nombre, subtotal, descuento, total,
                         metodo_pago, estado)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'completada')`,
                    [
                        empresaId,
                        usuarioId,
                        numeroVenta,
                        nombreCliente || null,
                        subtotal,
                        descuentoFinal,
                        total,
                        metodo_pago
                    ]
                );

                ventaId = resultado.insertId;
                break;
            } catch (error) {
                if (error.code !== "ER_DUP_ENTRY" || intento === 4) {
                    throw error;
                }
            }
        }

        if (!ventaId) {
            throw new Error("No se pudo generar el número de venta");
        }

        for (const item of itemsVenta) {
            await conexion.execute(
                `INSERT INTO detalles_venta
                    (venta_id, producto_id, cantidad, precio_unitario)
                 VALUES (?, ?, ?, ?)`,
                [
                    ventaId,
                    item.producto_id,
                    item.cantidad,
                    item.precio_unitario
                ]
            );

            const [actualizacion] = await conexion.execute(
                `UPDATE productos
                 SET stock = stock - ?
                 WHERE id = ?
                   AND empresa_id = ?
                   AND estado = 'activo'
                   AND stock >= ?`,
                [
                    item.cantidad,
                    item.producto_id,
                    empresaId,
                    item.cantidad
                ]
            );

            if (actualizacion.affectedRows !== 1) {
                throw Object.assign(
                    new Error(`No se pudo actualizar el stock de "${item.nombre}"`),
                    { status: 409 }
                );
            }

            await conexion.execute(
                `INSERT INTO movimientos_inventario
                    (empresa_id, producto_id, usuario_id, tipo, cantidad, motivo)
                 VALUES (?, ?, ?, 'salida', ?, ?)`,
                [
                    empresaId,
                    item.producto_id,
                    usuarioId,
                    item.cantidad,
                    `Venta ${numeroVenta}`
                ]
            );
        }

        await conexion.commit();

        return res.status(201).json({
            mensaje: "Venta registrada correctamente",
            venta: {
                id: ventaId,
                numero_venta: numeroVenta,
                cliente_id: clienteGuardado,
                cliente_nombre: nombreCliente || null,
                subtotal,
                descuento: descuentoFinal,
                total,
                metodo_pago,
                productos: itemsVenta.map(item => ({
                    producto_id: item.producto_id,
                    nombre: item.nombre,
                    cantidad: item.cantidad,
                    precio_unitario: item.precio_unitario
                }))
            }
        });
    } catch (error) {
        await conexion.rollback();

        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                mensaje: "Ya existe un cliente con ese DNI en esta empresa."
            });
        }

        if (error.status) {
            return res.status(error.status).json({
                mensaje: error.message
            });
        }

        console.error("Error al registrar venta:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo registrar la venta"
        });
    } finally {
        conexion.release();
    }
});

// Obtener historial de ventas.
router.get("/historial", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;

        const [ventas] = await pool.execute(
            `SELECT
                v.id,
                v.numero_venta,
                v.cliente_nombre,
                v.subtotal,
                v.descuento,
                v.total,
                v.metodo_pago,
                v.estado,
                v.creado_en,
                u.nombre AS vendedor,
                (
                    SELECT COUNT(*)
                    FROM detalles_venta dv
                    WHERE dv.venta_id = v.id
                ) AS productos_diferentes
            FROM ventas v
            LEFT JOIN usuarios u
                ON u.id = v.usuario_id
                AND u.empresa_id = v.empresa_id
            WHERE v.empresa_id = ?
            ORDER BY v.creado_en DESC, v.id DESC
            LIMIT 100`,
            [empresaId]
        );

        return res.json({ ventas });
    } catch (error) {
        console.error("Error al obtener el historial de ventas:", error.message);
        return res.status(500).json({
            mensaje: "No se pudo obtener el historial de ventas"
        });
    }
});

module.exports = router;
