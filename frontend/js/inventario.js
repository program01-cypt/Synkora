
const API_URL = "http://localhost:3000";

const token = localStorage.getItem("token");
const usuarioGuardado = localStorage.getItem("usuarioLogueado");

// ==========================================
// VERIFICAR SESIÓN
// ==========================================

if (!token || !usuarioGuardado) {
    window.location.replace("login.html");
} else {
    try {
        const usuario = JSON.parse(usuarioGuardado);

        document.getElementById("userName").textContent =
            usuario.nombre || usuario.correo || "Usuario";

        document.getElementById("userRole").textContent =
            usuario.rol || "Miembro";

        document.getElementById("userAvatar").textContent =
            (usuario.nombre || usuario.correo || "U")
                .trim()
                .charAt(0)
                .toUpperCase();
    } catch {
        localStorage.removeItem("token");
        localStorage.removeItem("usuarioLogueado");
        window.location.replace("login.html");
    }
}

// ==========================================
// ELEMENTOS HTML
// ==========================================

const tablaProductos = document.getElementById("tablaProductos");
const campoBusqueda = document.getElementById("busqueda");
const mensaje = document.getElementById("mensaje");
const modal = document.getElementById("modalProducto");
const formulario = document.getElementById("formProducto");
const mensajeFormulario = document.getElementById("mensajeFormulario");
const btnGuardar = document.getElementById("btnGuardar");

const modalHistorial = document.getElementById("modalHistorial");
const tablaHistorial = document.getElementById("tablaHistorial");
const mensajeHistorial = document.getElementById("mensajeHistorial");
const nombreProductoHistorial =
    document.getElementById("nombreProductoHistorial");
const contadorHistorial = document.getElementById("contadorHistorial");

let productosActuales = [];
let productosConStockBajo = [];
let productoHistorialActual = null;

// ==========================================
// UTILIDADES
// ==========================================

function escaparHTML(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[caracter]);
}

function dinero(valor) {
    return Number(valor || 0).toLocaleString("es-PE", {
        style: "currency",
        currency: "PEN"
    });
}

function mostrarMensaje(texto, tipo = "success") {
    mensaje.textContent = texto;
    mensaje.className = `message visible ${tipo}`;
}

function limpiarMensaje() {
    mensaje.textContent = "";
    mensaje.className = "message";
}

// ==========================================
// CONEXIÓN CON EL BACKEND
// ==========================================

async function pedirAPI(ruta, opciones = {}) {
    const respuesta = await fetch(`${API_URL}${ruta}`, {
        ...opciones,
        headers: {
            Authorization: `Bearer ${token}`,
            ...(opciones.body
                ? { "Content-Type": "application/json" }
                : {}),
            ...opciones.headers
        }
    });

    const resultado = await respuesta.json().catch(() => ({}));

    if (respuesta.status === 401 || respuesta.status === 403) {
        localStorage.removeItem("token");
        localStorage.removeItem("usuarioLogueado");
        window.location.replace("login.html");

        throw new Error(
            "Tu sesión ha expirado o no tienes autorización."
        );
    }

    if (!respuesta.ok) {
        throw new Error(
            resultado.mensaje || "No se pudo completar la operación."
        );
    }

    return resultado;
}

// ==========================================
// MOSTRAR PRODUCTOS
// ==========================================

function renderizarProductos(lista) {
    if (lista.length === 0) {
        tablaProductos.innerHTML = `
            <tr>
                <td colspan="8" class="empty">
                    No se encontraron productos.
                </td>
            </tr>
        `;

        document.getElementById("contadorProductos").textContent =
            "0 productos mostrados";

        return;
    }

    tablaProductos.innerHTML = lista.map(producto => {
        const stock = Number(producto.stock);
        const minimo = Number(producto.stock_minimo);
        const stockBajo = stock <= minimo;
        const activo = producto.estado === "activo";

        return `
            <tr>
                <td>
                    <div class="product-name">
                        ${escaparHTML(producto.nombre)}
                    </div>
                    <div class="product-description">
                        ${escaparHTML(
                            producto.descripcion || "Sin descripción"
                        )}
                    </div>
                </td>

                <td>${escaparHTML(producto.codigo || "—")}</td>

                <td>
                    ${escaparHTML(producto.categoria || "Sin categoría")}
                </td>

                <td>
                    <span class="stock-badge ${
                        stockBajo ? "stock-low" : "stock-ok"
                    }">
                        ${stock} unidades
                    </span>
                </td>

                <td>${dinero(producto.costo_compra)}</td>

                <td>${dinero(producto.precio_venta)}</td>

                <td>
                    <span class="state-badge ${
                        activo ? "state-active" : "state-inactive"
                    }">
                        ${activo ? "Activo" : "Inactivo"}
                    </span>
                </td>

                <td>
                    <button
                        type="button"
                        class="btn-movimiento"
                        data-accion="movimiento"
                        data-id="${Number(producto.id)}"
                    >
                        Movimientos
                    </button>
                </td>
            </tr>
        `;
    }).join("");

    document.getElementById("contadorProductos").textContent =
        `${lista.length} producto${
            lista.length === 1 ? "" : "s"
        } mostrado${lista.length === 1 ? "" : "s"}`;
}

// ==========================================
// BUSCAR PRODUCTOS
// ==========================================

function filtrarProductos() {
    const termino = campoBusqueda.value.trim().toLowerCase();

    const filtrados = productosActuales.filter(producto =>
        [
            producto.nombre,
            producto.codigo,
            producto.categoria,
            producto.descripcion
        ].some(valor =>
            String(valor || "").toLowerCase().includes(termino)
        )
    );

    renderizarProductos(filtrados);
}

// ==========================================
// ALERTAS DE STOCK BAJO
// ==========================================

function renderizarAlertas(lista) {
    const contenedor = document.getElementById("listaAlertas");

    if (lista.length === 0) {
        contenedor.innerHTML = `
            <p class="empty">
                No hay productos activos con stock bajo.
            </p>
        `;
        return;
    }

    contenedor.innerHTML = lista.map(producto => `
        <div class="alert-row">
            <div>
                <strong>${escaparHTML(producto.nombre)}</strong>
                <p>
                    Código: ${escaparHTML(producto.codigo || "—")}
                    · ${escaparHTML(
                        producto.categoria || "Sin categoría"
                    )}
                </p>
            </div>

            <div class="alert-quantity">
                <strong>${Number(producto.stock)} unidades</strong>
                <p>Mínimo: ${Number(producto.stock_minimo)}</p>
            </div>
        </div>
    `).join("");
}

// ==========================================
// CARGAR PRODUCTOS
// ==========================================

async function cargarProductos() {
    limpiarMensaje();

    try {
        const resultado = await pedirAPI("/api/productos");

        productosActuales = resultado.productos || [];

        document.getElementById("totalProductos").textContent =
            resultado.total ?? productosActuales.length;

        const valorTotal = productosActuales.reduce(
            (total, producto) =>
                total +
                Number(producto.costo_compra || 0) *
                Number(producto.stock || 0),
            0
        );

        document.getElementById("valorInventario").textContent =
            dinero(valorTotal);

        filtrarProductos();
    } catch (error) {
        console.error("Error al cargar productos:", error);
        mostrarMensaje(error.message, "error");

        tablaProductos.innerHTML = `
            <tr>
                <td colspan="8" class="empty">
                    No se pudieron cargar los productos.
                </td>
            </tr>
        `;
    }
}

// ==========================================
// CARGAR ALERTAS
// ==========================================

async function cargarAlertas() {
    try {
        const resultado = await pedirAPI(
            "/api/productos/alertas/stock-bajo"
        );

        productosConStockBajo = resultado.productos || [];

        document.getElementById("totalStockBajo").textContent =
            resultado.total ?? productosConStockBajo.length;

        renderizarAlertas(productosConStockBajo);
    } catch (error) {
        console.error("Error al cargar alertas:", error);

        document.getElementById("totalStockBajo").textContent = "—";

        document.getElementById("listaAlertas").innerHTML = `
            <p class="empty">
                No se pudieron consultar las alertas.
            </p>
        `;
    }
}

// ==========================================
// FORMATEAR FECHA
// ==========================================

function formatearFecha(fecha) {
    if (!fecha) return "—";

    const fechaValida = new Date(
        String(fecha).replace(" ", "T")
    );

    if (Number.isNaN(fechaValida.getTime())) {
        return String(fecha);
    }

    return fechaValida.toLocaleString("es-PE", {
        dateStyle: "short",
        timeStyle: "short"
    });
}

// ==========================================
// MOSTRAR HISTORIAL DE MOVIMIENTOS
// ==========================================

function mostrarHistorial(movimientos) {
    if (movimientos.length === 0) {
        tablaHistorial.innerHTML = `
            <tr>
                <td colspan="5" class="empty">
                    Este producto todavía no tiene movimientos.
                </td>
            </tr>
        `;

        contadorHistorial.textContent = "0 movimientos";
        return;
    }

    tablaHistorial.innerHTML = movimientos.map(movimiento => {
        const tipo = String(movimiento.tipo || "").toLowerCase();

        const etiquetas = {
            entrada: "Entrada",
            salida: "Salida",
            ajuste: "Ajuste"
        };

        const clases = {
            entrada: "state-active",
            salida: "state-inactive",
            ajuste: "stock-badge"
        };

        const etiqueta = etiquetas[tipo] || tipo;
        const clase = clases[tipo] || "";

        return `
            <tr>
                <td>
                    <span class="${clase}">
                        ${escaparHTML(etiqueta)}
                    </span>
                </td>

                <td>${Number(movimiento.cantidad)}</td>

                <td>
                    ${escaparHTML(movimiento.motivo || "Sin motivo")}
                </td>

                <td>
                    ${escaparHTML(movimiento.usuario || "Usuario")}
                </td>

                <td>
                    ${escaparHTML(formatearFecha(movimiento.creado_en))}
                </td>
            </tr>
        `;
    }).join("");

    contadorHistorial.textContent =
        `${movimientos.length} movimiento${
            movimientos.length === 1 ? "" : "s"
        }`;
}

// ==========================================
// CONSULTAR HISTORIAL EN EL BACKEND
// ==========================================

async function consultarHistorial(producto) {
    productoHistorialActual = producto;

    nombreProductoHistorial.textContent =
        producto.nombre || "Producto seleccionado";

    tablaHistorial.innerHTML = `
        <tr>
            <td colspan="5" class="empty">
                Cargando historial...
            </td>
        </tr>
    `;

    mensajeHistorial.textContent = "";
    mensajeHistorial.className = "message";
    contadorHistorial.textContent = "Consultando...";

    if (!modalHistorial.open) {
        modalHistorial.showModal();
    }

    try {
        const resultado = await pedirAPI(
            `/api/productos/${Number(producto.id)}/movimientos`
        );

        mostrarHistorial(resultado.movimientos || []);
    } catch (error) {
        console.error("Error al consultar historial:", error);

        tablaHistorial.innerHTML = `
            <tr>
                <td colspan="5" class="empty">
                    No se pudo cargar el historial.
                </td>
            </tr>
        `;

        contadorHistorial.textContent = "Error al consultar";
        mensajeHistorial.textContent = error.message;
        mensajeHistorial.className = "message visible error";
    }
}

// ==========================================
// CERRAR MODAL DEL HISTORIAL
// ==========================================

function cerrarModalHistorial() {
    modalHistorial.close();
}

document.getElementById("btnCerrarHistorial").addEventListener(
    "click",
    cerrarModalHistorial
);

document.getElementById("btnCerrarHistorialAbajo").addEventListener(
    "click",
    cerrarModalHistorial
);

modalHistorial.addEventListener("click", evento => {
    if (evento.target === modalHistorial) {
        cerrarModalHistorial();
    }
});

// ==========================================
// REGISTRAR MOVIMIENTO DE INVENTARIO
// ==========================================

async function registrarMovimiento(producto) {
    const seleccion = window.prompt(
        `Producto: ${producto.nombre}\n` +
        `Stock actual: ${producto.stock} unidades\n\n` +
        "Selecciona el movimiento:\n" +
        "1 = Entrada de stock\n" +
        "2 = Salida de stock\n" +
        "3 = Ajustar stock final"
    );

    if (seleccion === null) return;

    const tipos = {
        "1": "entrada",
        "2": "salida",
        "3": "ajuste"
    };

    const tipo = tipos[seleccion.trim()];

    if (!tipo) {
        mostrarMensaje(
            "Selecciona 1, 2 o 3 para elegir el movimiento.",
            "error"
        );
        return;
    }

    const textoCantidad = tipo === "ajuste"
        ? "Ingresa el stock final deseado:"
        : "Ingresa la cantidad de unidades:";

    const cantidadTexto = window.prompt(
        `${producto.nombre}\n${textoCantidad}`
    );

    if (cantidadTexto === null) return;

    const cantidad = Number(cantidadTexto.trim());

    if (
        cantidadTexto.trim() === "" ||
        !Number.isInteger(cantidad) ||
        cantidad < 0 ||
        (tipo !== "ajuste" && cantidad === 0)
    ) {
        mostrarMensaje(
            tipo === "ajuste"
                ? "El stock final debe ser un entero igual o mayor que cero."
                : "La cantidad debe ser un entero mayor que cero.",
            "error"
        );
        return;
    }

    if (tipo === "salida" && cantidad > Number(producto.stock)) {
        mostrarMensaje(
            `No puedes retirar ${cantidad} unidades. ` +
            `Solo hay ${producto.stock} en stock.`,
            "error"
        );
        return;
    }

    const motivo = window.prompt(
        "Motivo del movimiento (opcional):\n" +
        "Ejemplo: compra a proveedor, venta o corrección."
    );

    if (motivo === null) return;

    const boton = tablaProductos.querySelector(
        `button[data-accion="movimiento"]` +
        `[data-id="${Number(producto.id)}"]`
    );

    if (boton) {
        boton.disabled = true;
        boton.textContent = "Guardando...";
    }

    try {
        const datos = {
            tipo,
            cantidad,
            motivo: motivo.trim() || null
        };

        const resultado = await pedirAPI(
            `/api/productos/${Number(producto.id)}/movimientos`,
            {
                method: "POST",
                body: JSON.stringify(datos)
            }
        );

        mostrarMensaje(
            resultado.mensaje ||
            "Movimiento de inventario registrado correctamente."
        );

        await Promise.all([
            cargarProductos(),
            cargarAlertas()
        ]);

        // Si el historial de este producto está abierto,
        // volver a consultar los registros actualizados.
        if (
            modalHistorial.open &&
            productoHistorialActual &&
            Number(productoHistorialActual.id) === Number(producto.id)
        ) {
            const productoActualizado = productosActuales.find(
                item => Number(item.id) === Number(producto.id)
            );

            if (productoActualizado) {
                await consultarHistorial(productoActualizado);
            }
        }
    } catch (error) {
        console.error("Error al registrar movimiento:", error);
        mostrarMensaje(error.message, "error");
    } finally {
        if (boton && boton.isConnected) {
            boton.disabled = false;
            boton.textContent = "Movimientos";
        }
    }
}

// ==========================================
// BOTÓN MOVIMIENTOS: HISTORIAL O REGISTRO
// ==========================================

tablaProductos.addEventListener("click", async evento => {
    const boton = evento.target.closest(
        'button[data-accion="movimiento"]'
    );

    if (!boton) return;

    const productoId = Number(boton.dataset.id);

    const producto = productosActuales.find(
        item => Number(item.id) === productoId
    );

    if (!producto) {
        mostrarMensaje(
            "No se encontró el producto seleccionado. Actualiza la página.",
            "error"
        );
        return;
    }

    const opcion = window.prompt(
        `Producto: ${producto.nombre}\n\n` +
        "¿Qué deseas hacer?\n\n" +
        "1 = Ver historial de movimientos\n" +
        "2 = Registrar un movimiento"
    );

    if (opcion === null) return;

    if (opcion.trim() === "1") {
        await consultarHistorial(producto);
    } else if (opcion.trim() === "2") {
        await registrarMovimiento(producto);
    } else {
        mostrarMensaje(
            "Selecciona 1 para ver el historial o 2 para registrar un movimiento.",
            "error"
        );
    }
});

// ==========================================
// MODAL PARA NUEVO PRODUCTO
// ==========================================

document.getElementById("btnNuevo").addEventListener("click", () => {
    formulario.reset();
    mensajeFormulario.textContent = "";
    mensajeFormulario.className = "message";
    modal.showModal();
});

function cerrarModal() {
    modal.close();
}

document.getElementById("btnCerrar").addEventListener(
    "click",
    cerrarModal
);

document.getElementById("btnCancelar").addEventListener(
    "click",
    cerrarModal
);

modal.addEventListener("click", evento => {
    if (evento.target === modal) {
        cerrarModal();
    }
});

campoBusqueda.addEventListener("input", filtrarProductos);

// ==========================================
// GUARDAR NUEVO PRODUCTO
// ==========================================

formulario.addEventListener("submit", async evento => {
    evento.preventDefault();

    const datosFormulario = new FormData(formulario);

    const datos = {
        nombre: datosFormulario.get("nombre").trim(),
        codigo: datosFormulario.get("codigo").trim() || null,
        categoria: datosFormulario.get("categoria").trim() || null,
        descripcion: datosFormulario.get("descripcion").trim() || null,
        precio_venta: Number(datosFormulario.get("precio_venta")),
        costo_compra: Number(datosFormulario.get("costo_compra")),
        stock: Number(datosFormulario.get("stock")),
        stock_minimo: Number(datosFormulario.get("stock_minimo"))
    };

    if (
        !datos.nombre ||
        !Number.isFinite(datos.precio_venta) ||
        datos.precio_venta < 0 ||
        !Number.isFinite(datos.costo_compra) ||
        datos.costo_compra < 0 ||
        !Number.isInteger(datos.stock) ||
        datos.stock < 0 ||
        !Number.isInteger(datos.stock_minimo) ||
        datos.stock_minimo < 0
    ) {
        mensajeFormulario.textContent =
            "Revisa el nombre, los precios y las cantidades.";

        mensajeFormulario.className = "message visible error";
        return;
    }

    btnGuardar.disabled = true;
    btnGuardar.textContent = "Guardando...";

    try {
        const resultado = await pedirAPI("/api/productos", {
            method: "POST",
            body: JSON.stringify(datos)
        });

        cerrarModal();
        formulario.reset();

        mostrarMensaje(
            resultado.mensaje || "Producto registrado correctamente."
        );

        await Promise.all([
            cargarProductos(),
            cargarAlertas()
        ]);
    } catch (error) {
        mensajeFormulario.textContent = error.message;
        mensajeFormulario.className = "message visible error";
    } finally {
        btnGuardar.disabled = false;
        btnGuardar.textContent = "Guardar producto";
    }
});

// ==========================================
// CERRAR SESIÓN
// ==========================================

document.getElementById("btnLogout").addEventListener("click", () => {
    localStorage.removeItem("token");
    localStorage.removeItem("usuarioLogueado");
    window.location.replace("login.html");
});

// ==========================================
// INICIALIZAR INVENTARIO
// ==========================================

if (token && usuarioGuardado) {
    cargarProductos();
    cargarAlertas();
}
