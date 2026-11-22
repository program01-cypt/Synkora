
const API_URL = "http://localhost:3000";

const token = localStorage.getItem("token");
const usuarioGuardado = localStorage.getItem("usuarioLogueado");

let productos = [];
let carrito = [];
let clientes = [];

const elemento = id => document.getElementById(id);

function escaparHTML(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, caracter => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[caracter]);
}

function mostrarMensaje(texto, tipo = "info") {
    const mensaje = elemento("mensaje");
    mensaje.textContent = texto;
    mensaje.className = `message ${tipo}`;
}

function ocultarMensaje() {
    elemento("mensaje").textContent = "";
    elemento("mensaje").className = "message";
}

function formatearSoles(valor) {
    return "S/ " + Number(valor).toLocaleString("es-PE", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

function validarSesion() {
    if (!token || !usuarioGuardado) {
        window.location.href = "login.html";
        return false;
    }

    try {
        const usuario = JSON.parse(usuarioGuardado);

        elemento("userName").textContent = usuario.nombre || "Usuario";
        elemento("userRole").textContent = usuario.rol || "Miembro";
        elemento("userAvatar").textContent =
            (usuario.nombre || "U").charAt(0).toUpperCase();

        return true;
    } catch {
        localStorage.removeItem("token");
        localStorage.removeItem("usuarioLogueado");
        window.location.href = "login.html";
        return false;
    }
}

async function pedirAPI(ruta, opciones = {}) {
    const respuesta = await fetch(`${API_URL}${ruta}`, {
        ...opciones,
        headers: {
            ...(opciones.headers || {}),
            Authorization: `Bearer ${token}`,
            ...(opciones.body ? {
                "Content-Type": "application/json"
            } : {})
        }
    });

    if (respuesta.status === 401 || respuesta.status === 403) {
        localStorage.removeItem("token");
        localStorage.removeItem("usuarioLogueado");
        window.location.href = "login.html";
        throw new Error("Tu sesión expiró. Vuelve a iniciar sesión.");
    }

    return respuesta;
}

async function cargarClientes() {
    const selector = elemento("clienteExistente");

    try {
        const respuesta = await pedirAPI("/api/clientes");

        if (!respuesta.ok) {
            throw new Error("No se pudieron cargar los clientes.");
        }

        const datos = await respuesta.json();
        clientes = Array.isArray(datos.clientes) ? datos.clientes : [];

        selector.innerHTML = `
            <option value="">Venta sin cliente / Registrar uno nuevo</option>
            ${clientes
                .filter(cliente => cliente.estado === "activo")
                .map(cliente => `
                    <option value="${Number(cliente.id)}">
                        ${escaparHTML(cliente.nombre)}
                        ${cliente.documento
                            ? ` — ${escaparHTML(cliente.documento)}`
                            : ""}
                    </option>
                `).join("")}
        `;
    } catch (error) {
        mostrarMensaje(error.message, "error");
    }
}

function limpiarDatosCliente() {
    elemento("clienteNombre").value = "";
    elemento("clienteDocumento").value = "";
    elemento("clienteTelefono").value = "";
    elemento("clienteCorreo").value = "";
    elemento("clienteDireccion").value = "";
}

function seleccionarCliente() {
    const id = Number(elemento("clienteExistente").value);

    if (!id) {
        limpiarDatosCliente();
        return;
    }

    const cliente = clientes.find(item => Number(item.id) === id);

    if (!cliente) {
        limpiarDatosCliente();
        return;
    }

    elemento("clienteNombre").value = cliente.nombre || "";
    elemento("clienteDocumento").value = cliente.documento || "";
    elemento("clienteTelefono").value = cliente.telefono || "";
    elemento("clienteCorreo").value = cliente.correo || "";
    elemento("clienteDireccion").value = cliente.direccion || "";

    ocultarMensaje();
}

async function cargarProductos() {
    const lista = elemento("listaProductos");

    lista.innerHTML = '<p class="empty">Cargando productos...</p>';
    elemento("btnActualizar").disabled = true;
    ocultarMensaje();

    try {
        const respuesta = await pedirAPI("/api/ventas/productos");

        if (!respuesta.ok) {
            throw new Error("No se pudieron cargar los productos.");
        }

        const datos = await respuesta.json();
        productos = Array.isArray(datos.productos) ? datos.productos : [];

        carrito = carrito.map(item => {
            const actualizado = productos.find(
                producto => Number(producto.id) === Number(item.id)
            );

            if (!actualizado) return null;

            return {
                ...actualizado,
                cantidad: Math.min(item.cantidad, Number(actualizado.stock))
            };
        }).filter(item => item && item.cantidad > 0);

        renderizarProductos();
        renderizarCarrito();

        elemento("totalProductos").textContent = productos.length;
        elemento("totalUnidades").textContent = productos.reduce(
            (total, producto) => total + Number(producto.stock || 0),
            0
        );

        if (productos.length === 0) {
            mostrarMensaje(
                "No hay productos activos con stock disponible para vender.",
                "info"
            );
        } else {
            mostrarMensaje("Productos actualizados correctamente.", "success");
        }
    } catch (error) {
        lista.innerHTML = `<p class="empty">${escaparHTML(error.message)}</p>`;
        mostrarMensaje(
            "No se pudieron cargar los productos. Comprueba que el backend esté activo.",
            "error"
        );
    } finally {
        elemento("btnActualizar").disabled = false;
    }
}

function renderizarProductos() {
    const lista = elemento("listaProductos");
    const busqueda = elemento("busqueda").value.trim().toLowerCase();

    const filtrados = productos.filter(producto => {
        const nombre = String(producto.nombre || "").toLowerCase();
        const codigo = String(producto.codigo || "").toLowerCase();
        return nombre.includes(busqueda) || codigo.includes(busqueda);
    });

    if (filtrados.length === 0) {
        lista.innerHTML = '<p class="empty">No se encontraron productos disponibles.</p>';
        return;
    }

    lista.innerHTML = filtrados.map(producto => {
        const id = Number(producto.id);
        const enCarrito = carrito.find(item => Number(item.id) === id);
        const cantidadEnCarrito = enCarrito ? enCarrito.cantidad : 0;
        const stock = Number(producto.stock);

        return `
            <article class="product-card">
                <div class="product-info">
                    <h3>${escaparHTML(producto.nombre)}</h3>
                    <span class="product-code">
                        Código: ${escaparHTML(producto.codigo || "Sin código")}
                    </span>
                    <div class="product-meta">
                        <span>Stock: ${stock}</span>
                        ${cantidadEnCarrito > 0
                            ? `<span>En carrito: ${cantidadEnCarrito}</span>`
                            : ""}
                    </div>
                </div>
                <div class="product-price">${formatearSoles(producto.precio_venta)}</div>
                <button
                    class="add-button"
                    type="button"
                    data-agregar="${id}"
                    aria-label="Agregar ${escaparHTML(producto.nombre)} al carrito"
                    ${cantidadEnCarrito >= stock ? "disabled" : ""}
                >+</button>
            </article>
        `;
    }).join("");
}

function agregarProducto(id) {
    const producto = productos.find(item => Number(item.id) === Number(id));
    if (!producto) return;

    const existente = carrito.find(item => Number(item.id) === Number(id));

    if (existente) {
        if (existente.cantidad >= Number(producto.stock)) {
            mostrarMensaje("No puedes superar el stock disponible.", "error");
            return;
        }
        existente.cantidad++;
    } else {
        if (Number(producto.stock) < 1) {
            mostrarMensaje("Este producto no tiene stock disponible.", "error");
            return;
        }
        carrito.push({ ...producto, cantidad: 1 });
    }

    ocultarMensaje();
    renderizarProductos();
    renderizarCarrito();
}

function cambiarCantidad(id, cambio) {
    const item = carrito.find(producto => Number(producto.id) === Number(id));
    if (!item) return;

    const nuevaCantidad = item.cantidad + cambio;

    if (nuevaCantidad <= 0) {
        carrito = carrito.filter(producto => Number(producto.id) !== Number(id));
    } else if (nuevaCantidad > Number(item.stock)) {
        mostrarMensaje("La cantidad supera el stock disponible.", "error");
        return;
    } else {
        item.cantidad = nuevaCantidad;
    }

    ocultarMensaje();
    renderizarProductos();
    renderizarCarrito();
}

function eliminarProducto(id) {
    carrito = carrito.filter(producto => Number(producto.id) !== Number(id));
    ocultarMensaje();
    renderizarProductos();
    renderizarCarrito();
}

function renderizarCarrito() {
    const contenedor = elemento("carrito");
    elemento("totalCarrito").textContent = carrito.length;

    if (carrito.length === 0) {
        contenedor.innerHTML = `
            <div class="empty">Todavía no has agregado productos.</div>
        `;
    } else {
        contenedor.innerHTML = carrito.map(item => {
            const subtotalItem = Number(item.precio_venta) * item.cantidad;

            return `
                <article class="cart-item">
                    <div class="cart-item-top">
                        <strong>${escaparHTML(item.nombre)}</strong>
                        <span>${formatearSoles(subtotalItem)}</span>
                    </div>
                    <div class="cart-item-bottom">
                        <div class="quantity-controls">
                            <button type="button"
                                data-cantidad="${Number(item.id)}"
                                data-cambio="-1">−</button>
                            <span>${item.cantidad}</span>
                            <button type="button"
                                data-cantidad="${Number(item.id)}"
                                data-cambio="1"
                                ${item.cantidad >= Number(item.stock) ? "disabled" : ""}>+</button>
                        </div>
                        <button type="button" class="remove-item"
                            data-eliminar="${Number(item.id)}">×</button>
                    </div>
                </article>
            `;
        }).join("");
    }

    actualizarTotales();
    elemento("btnRegistrarVenta").disabled = carrito.length === 0;
}

function actualizarTotales() {
    const subtotal = carrito.reduce(
        (total, item) => total + Number(item.precio_venta) * item.cantidad,
        0
    );

    const descuentoIngresado = Number(elemento("descuento").value);
    const descuentoValido = Number.isFinite(descuentoIngresado)
        ? Math.max(0, descuentoIngresado)
        : 0;

    const descuento = Math.min(descuentoValido, subtotal);
    const total = Math.max(0, subtotal - descuento);

    elemento("subtotal").textContent = formatearSoles(subtotal);
    elemento("totalDescuento").textContent = formatearSoles(descuento);
    elemento("totalVenta").textContent = formatearSoles(total);
}

elemento("listaProductos").addEventListener("click", evento => {
    const boton = evento.target.closest("[data-agregar]");
    if (boton && !boton.disabled) agregarProducto(Number(boton.dataset.agregar));
});

elemento("carrito").addEventListener("click", evento => {
    const botonCantidad = evento.target.closest("[data-cantidad]");
    const botonEliminar = evento.target.closest("[data-eliminar]");

    if (botonCantidad && !botonCantidad.disabled) {
        cambiarCantidad(
            Number(botonCantidad.dataset.cantidad),
            Number(botonCantidad.dataset.cambio)
        );
    }

    if (botonEliminar) eliminarProducto(Number(botonEliminar.dataset.eliminar));
});

elemento("clienteExistente").addEventListener("change", seleccionarCliente);
elemento("busqueda").addEventListener("input", renderizarProductos);
elemento("descuento").addEventListener("input", actualizarTotales);
elemento("btnActualizar").addEventListener("click", cargarProductos);

elemento("btnLogout").addEventListener("click", () => {
    localStorage.removeItem("token");
    localStorage.removeItem("usuarioLogueado");
    window.location.href = "login.html";
});

elemento("btnRegistrarVenta").addEventListener("click", async () => {
    if (carrito.length === 0) {
        mostrarMensaje("Agrega al menos un producto.", "error");
        return;
    }

    const nombre = elemento("clienteNombre").value.trim();
    const documento = elemento("clienteDocumento").value.trim();
    const correo = elemento("clienteCorreo").value.trim();

    if (!nombre && (documento || correo ||
        elemento("clienteTelefono").value.trim() ||
        elemento("clienteDireccion").value.trim())) {
        mostrarMensaje("Ingresa el nombre del cliente.", "error");
        return;
    }

    const boton = elemento("btnRegistrarVenta");
    const clienteId = elemento("clienteExistente").value;

    const datosVenta = {
        cliente_id: clienteId || null,
        cliente_nombre: nombre || null,
        cliente_documento: documento || null,
        cliente_correo: correo || null,
        cliente_telefono: elemento("clienteTelefono").value.trim() || null,
        cliente_direccion: elemento("clienteDireccion").value.trim() || null,
        metodo_pago: elemento("metodoPago").value,
        descuento: Number(elemento("descuento").value || 0),
        productos: carrito.map(item => ({
            producto_id: Number(item.id),
            cantidad: Number(item.cantidad)
        }))
    };

    if (!Number.isFinite(datosVenta.descuento) || datosVenta.descuento < 0) {
        mostrarMensaje("Ingresa un descuento válido.", "error");
        return;
    }

    const subtotal = carrito.reduce(
        (suma, item) => suma + Number(item.precio_venta) * item.cantidad,
        0
    );

    if (datosVenta.descuento > subtotal) {
        mostrarMensaje("El descuento no puede superar el subtotal.", "error");
        return;
    }

    boton.disabled = true;
    boton.textContent = "Registrando venta...";
    ocultarMensaje();

    try {
        const respuesta = await pedirAPI("/api/ventas", {
            method: "POST",
            body: JSON.stringify(datosVenta)
        });

        const datos = await respuesta.json();

        if (!respuesta.ok) {
            throw new Error(datos.mensaje || "No se pudo registrar la venta.");
        }

        const venta = datos.venta;

        elemento("detalleResultado").textContent =
            `Número: ${venta.numero_venta} · Total: ${formatearSoles(venta.total)}`;
        elemento("panelResultado").hidden = false;

        carrito = [];
        elemento("clienteExistente").value = "";
        limpiarDatosCliente();
        elemento("metodoPago").value = "efectivo";
        elemento("descuento").value = "0";

        await cargarClientes();
        await cargarProductos();

        mostrarMensaje(`¡Venta ${venta.numero_venta} registrada correctamente!`, "success");

        elemento("panelResultado").scrollIntoView({
            behavior: "smooth",
            block: "center"
        });
    } catch (error) {
        mostrarMensaje(error.message, "error");
    } finally {
        boton.textContent = "Registrar venta";
        boton.disabled = carrito.length === 0;
    }
});

elemento("btnNuevaVenta").addEventListener("click", () => {
    carrito = [];
    elemento("clienteExistente").value = "";
    limpiarDatosCliente();
    elemento("metodoPago").value = "efectivo";
    elemento("descuento").value = "0";
    elemento("panelResultado").hidden = true;

    renderizarProductos();
    renderizarCarrito();
    ocultarMensaje();
});

if (validarSesion()) {
    cargarClientes();
    cargarProductos();
}
