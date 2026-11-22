
const express = require("express");
const pool = require("./database");
const verificarToken = require("./auth");

const router = express.Router();

// ==========================================
// LISTAR PRODUCTOS DE LA EMPRESA AUTENTICADA
// ==========================================

router.get("/", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;

        const [productos] = await pool.execute(
            `SELECT id, nombre, descripcion, codigo, categoria,
                    precio_venta, costo_compra, stock, stock_minimo,
                    estado, creado_en
             FROM productos
             WHERE empresa_id = ?
             ORDER BY id DESC`,
            [empresaId]
        );

        return res.json({
            total: productos.length,
            productos
        });
    } catch (error) {
        console.error("Error al listar productos:", error.message);

        return res.status(500).json({
            mensaje: "No se pudieron obtener los productos"
        });
    }
});

// ==========================================
// REGISTRAR UN PRODUCTO
// ==========================================

router.post("/", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;

        const {
            nombre,
            descripcion,
            codigo,
            categoria,
            precio_venta,
            costo_compra,
            stock,
            stock_minimo
        } = req.body;

        if (typeof nombre !== "string" || !nombre.trim()) {
            return res.status(400).json({
                mensaje: "El nombre del producto es obligatorio"
            });
        }

        const precio = precio_venta ?? 0;
        const costo = costo_compra ?? 0;
        const cantidad = stock ?? 0;
        const minimo = stock_minimo ?? 5;

        if (
            !Number.isFinite(Number(precio)) ||
            Number(precio) < 0 ||
            !Number.isFinite(Number(costo)) ||
            Number(costo) < 0 ||
            !Number.isInteger(Number(cantidad)) ||
            Number(cantidad) < 0 ||
            !Number.isInteger(Number(minimo)) ||
            Number(minimo) < 0
        ) {
            return res.status(400).json({
                mensaje: "Revisa los precios y las cantidades ingresadas"
            });
        }

        const [resultado] = await pool.execute(
            `INSERT INTO productos
                (empresa_id, nombre, descripcion, codigo, categoria,
                 precio_venta, costo_compra, stock, stock_minimo)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                empresaId,
                nombre.trim(),
                descripcion || null,
                codigo || null,
                categoria || null,
                Number(precio),
                Number(costo),
                Number(cantidad),
                Number(minimo)
            ]
        );

        return res.status(201).json({
            mensaje: "Producto registrado correctamente",
            id: resultado.insertId
        });
    } catch (error) {
        console.error("Error al registrar producto:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo registrar el producto"
        });
    }
});

// ==========================================
// ACTUALIZAR UN PRODUCTO
// ==========================================

router.put("/:id", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;
        const productoId = Number(req.params.id);

        if (!Number.isInteger(productoId) || productoId <= 0) {
            return res.status(400).json({
                mensaje: "El ID del producto no es válido"
            });
        }

        const {
            nombre,
            descripcion,
            codigo,
            categoria,
            precio_venta,
            costo_compra,
            stock,
            stock_minimo,
            estado
        } = req.body;

        if (typeof nombre !== "string" || !nombre.trim()) {
            return res.status(400).json({
                mensaje: "El nombre del producto es obligatorio"
            });
        }

        const precio = Number(precio_venta);
        const costo = Number(costo_compra);
        const cantidad = Number(stock);
        const minimo = Number(stock_minimo);

        if (
            !Number.isFinite(precio) || precio < 0 ||
            !Number.isFinite(costo) || costo < 0 ||
            !Number.isInteger(cantidad) || cantidad < 0 ||
            !Number.isInteger(minimo) || minimo < 0
        ) {
            return res.status(400).json({
                mensaje: "Revisa los precios y las cantidades"
            });
        }

        if (
            estado !== undefined &&
            !["activo", "inactivo"].includes(estado)
        ) {
            return res.status(400).json({
                mensaje: "El estado debe ser activo o inactivo"
            });
        }

        const [resultado] = await pool.execute(
            `UPDATE productos
             SET nombre = ?,
                 descripcion = ?,
                 codigo = ?,
                 categoria = ?,
                 precio_venta = ?,
                 costo_compra = ?,
                 stock = ?,
                 stock_minimo = ?,
                 estado = COALESCE(?, estado)
             WHERE id = ? AND empresa_id = ?`,
            [
                nombre.trim(),
                descripcion || null,
                codigo || null,
                categoria || null,
                precio,
                costo,
                cantidad,
                minimo,
                estado ?? null,
                productoId,
                empresaId
            ]
        );

        if (resultado.affectedRows === 0) {
            const [productos] = await pool.execute(
                `SELECT id FROM productos
                 WHERE id = ? AND empresa_id = ?`,
                [productoId, empresaId]
            );

            if (productos.length === 0) {
                return res.status(404).json({
                    mensaje: "Producto no encontrado en tu empresa"
                });
            }
        }

        return res.json({
            mensaje: "Producto actualizado correctamente"
        });
    } catch (error) {
        console.error("Error al actualizar producto:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo actualizar el producto"
        });
    }
});

// ==========================================
// REGISTRAR UN MOVIMIENTO DE INVENTARIO
// ==========================================

router.post("/:id/movimientos", verificarToken, async (req, res) => {
    let conexion;

    try {
        const empresaId = req.usuario.empresa_id;
        const usuarioId = req.usuario.id;
        const productoId = Number(req.params.id);

        const { tipo, cantidad, motivo } = req.body;

        if (!Number.isInteger(productoId) || productoId <= 0) {
            return res.status(400).json({
                mensaje: "El ID del producto no es válido"
            });
        }

        if (!["entrada", "salida", "ajuste"].includes(tipo)) {
            return res.status(400).json({
                mensaje: "El tipo debe ser entrada, salida o ajuste"
            });
        }

        if (!Number.isInteger(cantidad) || cantidad < 1) {
            return res.status(400).json({
                mensaje: "La cantidad debe ser un entero mayor que cero"
            });
        }

        if (
            motivo !== undefined &&
            motivo !== null &&
            typeof motivo !== "string"
        ) {
            return res.status(400).json({
                mensaje: "El motivo debe ser un texto"
            });
        }

        conexion = await pool.getConnection();
        await conexion.beginTransaction();

        const [productos] = await conexion.execute(
            `SELECT id, stock
             FROM productos
             WHERE id = ? AND empresa_id = ?
             FOR UPDATE`,
            [productoId, empresaId]
        );

        if (productos.length === 0) {
            await conexion.rollback();

            return res.status(404).json({
                mensaje: "Producto no encontrado en tu empresa"
            });
        }

        const stockAnterior = productos[0].stock;
        let stockNuevo;

        if (tipo === "entrada") {
            stockNuevo = stockAnterior + cantidad;
        } else if (tipo === "salida") {
            if (cantidad > stockAnterior) {
                await conexion.rollback();

                return res.status(400).json({
                    mensaje: "No hay suficiente stock para esta salida",
                    stock_actual: stockAnterior
                });
            }

            stockNuevo = stockAnterior - cantidad;
        } else {
            // En un ajuste, cantidad representa el stock final deseado.
            stockNuevo = cantidad;
        }

        await conexion.execute(
            `UPDATE productos
             SET stock = ?
             WHERE id = ? AND empresa_id = ?`,
            [stockNuevo, productoId, empresaId]
        );

        await conexion.execute(
            `INSERT INTO movimientos_inventario
                (empresa_id, producto_id, usuario_id, tipo, cantidad, motivo)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                empresaId,
                productoId,
                usuarioId,
                tipo,
                cantidad,
                motivo?.trim() || null
            ]
        );

        await conexion.commit();

        return res.status(201).json({
            mensaje: "Movimiento registrado correctamente",
            producto_id: productoId,
            tipo,
            stock_anterior: stockAnterior,
            stock_nuevo: stockNuevo
        });
    } catch (error) {
        if (conexion) {
            try {
                await conexion.rollback();
            } catch (errorRollback) {
                console.error(
                    "Error al revertir la transacción:",
                    errorRollback.message
                );
            }
        }

        console.error("Error al registrar movimiento:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo registrar el movimiento"
        });
    } finally {
        if (conexion) {
            conexion.release();
        }
    }
});

// ==========================================
// CONSULTAR HISTORIAL DE MOVIMIENTOS
// ==========================================

router.get("/:id/movimientos", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;
        const productoId = Number(req.params.id);

        if (!Number.isInteger(productoId) || productoId <= 0) {
            return res.status(400).json({
                mensaje: "El ID del producto no es válido"
            });
        }

        const [productos] = await pool.execute(
            `SELECT id, nombre
             FROM productos
             WHERE id = ? AND empresa_id = ?`,
            [productoId, empresaId]
        );

        if (productos.length === 0) {
            return res.status(404).json({
                mensaje: "Producto no encontrado en tu empresa"
            });
        }

        const [movimientos] = await pool.execute(
            `SELECT
                m.id,
                m.tipo,
                m.cantidad,
                m.motivo,
                m.creado_en,
                u.nombre AS usuario
             FROM movimientos_inventario AS m
             INNER JOIN usuarios AS u
                ON u.id = m.usuario_id
               AND u.empresa_id = m.empresa_id
             WHERE m.producto_id = ?
               AND m.empresa_id = ?
             ORDER BY m.creado_en DESC, m.id DESC`,
            [productoId, empresaId]
        );

        return res.json({
            producto: productos[0].nombre,
            total: movimientos.length,
            movimientos
        });
    } catch (error) {
        console.error("Error al consultar movimientos:", error.message);

        return res.status(500).json({
            mensaje: "No se pudo consultar el historial"
        });
    }
});

// ==========================================
// LISTAR PRODUCTOS CON STOCK BAJO
// ==========================================

router.get("/alertas/stock-bajo", verificarToken, async (req, res) => {
    try {
        const empresaId = req.usuario.empresa_id;

        const [productos] = await pool.execute(
            `SELECT
                id,
                nombre,
                codigo,
                categoria,
                stock,
                stock_minimo
            FROM productos
            WHERE empresa_id = ?
              AND estado = 'activo'
              AND stock <= stock_minimo
            ORDER BY stock ASC, nombre ASC`,
            [empresaId]
        );

        return res.json({
            total: productos.length,
            productos
        });

    } catch (error) {
        console.error(
            "Error al consultar alertas de stock bajo:",
            error.message
        );

        return res.status(500).json({
            mensaje: "No se pudieron obtener las alertas de stock bajo"
        });
    }
});

module.exports = router;
