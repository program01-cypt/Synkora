"use strict";

// ============================================
// CONFIGURACIÓN
// ============================================

const API_URL = "http://localhost:3000/api/clientes";

// Elementos principales
const clientsTableBody = document.getElementById("clientsTableBody");
const totalClientes = document.getElementById("totalClientes");
const clientesActivos = document.getElementById("clientesActivos");
const clientesInactivos = document.getElementById("clientesInactivos");
const tableCount = document.getElementById("tableCount");

const searchClient = document.getElementById("searchClient");
const statusFilter = document.getElementById("statusFilter");
const messageBox = document.getElementById("messageBox");

const clientModal = document.getElementById("clientModal");
const clientForm = document.getElementById("clientForm");
const modalTitle = document.getElementById("modalTitle");
const saveClientButton = document.getElementById("saveClientButton");

const newClientButton = document.getElementById("newClientButton");
const closeModalButton = document.getElementById("closeModalButton");
const cancelModalButton = document.getElementById("cancelModalButton");
const refreshButton = document.getElementById("refreshButton");
const logoutButton = document.getElementById("logoutButton");

// Campos del formulario
const clientId = document.getElementById("clientId");
const clientName = document.getElementById("clientName");
const clientDocument = document.getElementById("clientDocument");
const clientEmail = document.getElementById("clientEmail");
const clientPhone = document.getElementById("clientPhone");
const clientAddress = document.getElementById("clientAddress");

// Estado de la página
let clientes = [];
let mensajeTimeout = null;
let cargandoClientes = false;

// ============================================
// SESIÓN Y AUTENTICACIÓN
// ============================================

function obtenerToken() {
    return localStorage.getItem("token");
}

function obtenerUsuario() {
    const datos = localStorage.getItem("usuarioLogueado");

    if (!datos) {
        return null;
    }

    try {
        return JSON.parse(datos);
    } catch {
        return { nombre: datos };
    }
}

function configurarUsuario() {
    const usuario = obtenerUsuario();

    const nombre =
        usuario?.nombre ||
        usuario?.nombres ||
        usuario?.correo ||
        usuario?.email ||
        "Usuario";

    const rol = usuario?.rol || "Usuario";
    const inicial = String(nombre).trim().charAt(0).toUpperCase() || "U";

    document.getElementById("userName").textContent = nombre;
    document.getElementById("userRole").textContent = rol;
    document.getElementById("userAvatar").textContent = inicial;
    document.getElementById("topbarAvatar").textContent = inicial;
}

function verificarSesion() {
    const token = obtenerToken();

    if (!token) {
        window.location.href = "login.html";
        return false;
    }

    configurarUsuario();
    return true;
}

// ============================================
// PETICIONES A LA API
// ============================================

async function solicitarAPI(url, opciones = {}) {
    const token = obtenerToken();

    if (!token) {
        window.location.href = "login.html";
        throw new Error("Tu sesión no está disponible. Inicia sesión nuevamente.");
    }

    const respuesta = await fetch(url, {
        ...opciones,
        headers: {
            ...(opciones.body ? { "Content-Type": "application/json" } : {}),
            ...opciones.headers,
            Authorization: `Bearer ${token}`
        }
    });

    let datos;

    try {
        datos = await respuesta.json();
    } catch {
        datos = {};
    }

    if (respuesta.status === 401) {
        mostrarMensaje(
            "Tu sesión ha expirado o no es válida. Inicia sesión nuevamente.",
            "error"
        );

        throw new Error("Sesión no válida.");
    }

    if (!respuesta.ok) {
        throw new Error(
            datos.mensaje ||
            datos.error ||
            `Error del servidor (${respuesta.status}).`
        );
    }

    return datos;
}

// ============================================
// MENSAJES
// ============================================

function mostrarMensaje(mensaje, tipo = "info") {
    clearTimeout(mensajeTimeout);

    messageBox.textContent = mensaje;
    messageBox.className = `message-box ${tipo}`;
    messageBox.hidden = false;

    mensajeTimeout = setTimeout(() => {
        messageBox.hidden = true;
    }, 5000);
}

// ============================================
// SEGURIDAD AL MOSTRAR TEXTO
// ============================================

function escaparHTML(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, caracter => {
        const caracteres = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return caracteres[caracter];
    });
}

function obtenerIniciales(nombre) {
    const palabras = String(nombre || "CL")
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    if (palabras.length === 0) {
        return "CL";
    }

    return palabras
        .slice(0, 2)
        .map(palabra => palabra.charAt(0))
        .join("")
        .toUpperCase();
}

function formatearFecha(fecha) {
    if (!fecha) {
        return "—";
    }

    const valor = String(fecha);

    // MySQL puede devolver una fecha sin zona horaria.
    const coincidencia = valor.match(
        /^(\d{4})-(\d{2})-(\d{2})/
    );

    if (coincidencia) {
        return `${coincidencia[3]}/${coincidencia[2]}/${coincidencia[1]}`;
    }

    const fechaConvertida = new Date(fecha);

    if (Number.isNaN(fechaConvertida.getTime())) {
        return "—";
    }

    return fechaConvertida.toLocaleDateString("es-PE");
}

// ============================================
// CARGAR CLIENTES
// ============================================

async function cargarClientes() {
    if (cargandoClientes) {
        return;
    }

    cargandoClientes = true;
    refreshButton.disabled = true;

    clientsTableBody.innerHTML = `
        <tr>
            <td colspan="6" class="table-message">
                Cargando clientes...
            </td>
        </tr>
    `;

    try {
        const datos = await solicitarAPI(API_URL);

        if (!Array.isArray(datos.clientes)) {
            throw new Error("La API no devolvió una lista válida de clientes.");
        }

        clientes = datos.clientes;

        actualizarEstadisticas();
        renderizarClientes();
    } catch (error) {
        console.error("Error al cargar clientes:", error);

        clientsTableBody.innerHTML = `
            <tr>
                <td colspan="6" class="table-message">
                    No se pudieron cargar los clientes.
                    Comprueba el servidor y vuelve a intentarlo.
                </td>
            </tr>
        `;

        tableCount.textContent = "Error al cargar registros";

        if (error.message !== "Sesión no válida.") {
            mostrarMensaje(error.message, "error");
        }
    } finally {
        cargandoClientes = false;
        refreshButton.disabled = false;
    }
}

// ============================================
// ESTADÍSTICAS
// ============================================

function actualizarEstadisticas() {
    const activos = clientes.filter(
        cliente => cliente.estado === "activo"
    ).length;

    const inactivos = clientes.filter(
        cliente => cliente.estado === "inactivo"
    ).length;

    totalClientes.textContent = clientes.length;
    clientesActivos.textContent = activos;
    clientesInactivos.textContent = inactivos;
}

// ============================================
// BUSCADOR Y FILTROS
// ============================================

function obtenerClientesFiltrados() {
    const busqueda = searchClient.value
        .trim()
        .toLocaleLowerCase("es");

    const estadoSeleccionado = statusFilter.value;

    return clientes.filter(cliente => {
        const coincideBusqueda = [
            cliente.nombre,
            cliente.documento,
            cliente.correo,
            cliente.telefono,
            cliente.direccion
        ].some(valor =>
            String(valor || "")
                .toLocaleLowerCase("es")
                .includes(busqueda)
        );

        const coincideEstado =
            estadoSeleccionado === "todos" ||
            cliente.estado === estadoSeleccionado;

        return coincideBusqueda && coincideEstado;
    });
}

// ============================================
// DIBUJAR TABLA
// ============================================

function renderizarClientes() {
    const filtrados = obtenerClientesFiltrados();

    if (filtrados.length === 0) {
        const hayFiltros =
            searchClient.value.trim() !== "" ||
            statusFilter.value !== "todos";

        clientsTableBody.innerHTML = `
            <tr>
                <td colspan="6" class="table-message">
                    ${
                        hayFiltros
                            ? "No se encontraron clientes con esos filtros."
                            : "Todavía no hay clientes registrados. Pulsa «Nuevo cliente» para comenzar."
                    }
                </td>
            </tr>
        `;

        tableCount.textContent = hayFiltros
            ? "0 resultados"
            : "0 clientes registrados";

        return;
    }

    clientsTableBody.innerHTML = filtrados.map(cliente => {
        const nombre = escaparHTML(cliente.nombre);
        const documento = escaparHTML(cliente.documento || "—");
        const correo = escaparHTML(cliente.correo || "");
        const telefono = escaparHTML(cliente.telefono || "");
        const fecha = escaparHTML(formatearFecha(cliente.creado_en));
        const iniciales = escaparHTML(obtenerIniciales(cliente.nombre));

        const activo = cliente.estado === "activo";

        const estadoHTML = activo
            ? '<span class="status-badge active">Activo</span>'
            : '<span class="status-badge inactive">Inactivo</span>';

        const botonEstado = activo
            ? `<button type="button"
                       class="icon-button toggle-active"
                       data-action="estado"
                       data-id="${Number(cliente.id)}"
                       data-estado="inactivo"
                       title="Desactivar cliente"
                       aria-label="Desactivar ${nombre}">Desactivar</button>`
            : `<button type="button"
                       class="icon-button toggle-inactive"
                       data-action="estado"
                       data-id="${Number(cliente.id)}"
                       data-estado="activo"
                       title="Activar cliente"
                       aria-label="Activar ${nombre}">Activar</button>`;

        return `
            <tr>
                <td>
                    <div class="client-cell">
                        <div class="client-avatar">${iniciales}</div>
                        <div class="client-details">
                            <strong>${nombre}</strong>
                            <span>${correo || "Sin correo registrado"}</span>
                        </div>
                    </div>
                </td>

                <td>${documento}</td>

                <td>
                    <div class="contact-details">
                        <span>${correo || "Sin correo"}</span>
                        <span>${telefono || "Sin teléfono"}</span>
                    </div>
                </td>

                <td>${estadoHTML}</td>

                <td>${fecha}</td>

                <td>
                    <div class="action-group">
                        <button type="button"
                                class="icon-button"
                                data-action="editar"
                                data-id="${Number(cliente.id)}"
                                title="Editar cliente"
                                aria-label="Editar ${nombre}">Editar</button>
                        ${botonEstado}
                    </div>
                </td>
            </tr>
        `;
    }).join("");

    tableCount.textContent =
        `Mostrando ${filtrados.length} de ${clientes.length} clientes`;
}

// ============================================
// ABRIR Y CERRAR FORMULARIO
// ============================================

function abrirModal(cliente = null) {
    clientForm.reset();
    clientId.value = "";

    if (cliente) {
        modalTitle.textContent = "Editar cliente";
        saveClientButton.textContent = "Guardar cambios";

        clientId.value = cliente.id;
        clientName.value = cliente.nombre || "";
        clientDocument.value = cliente.documento || "";
        clientEmail.value = cliente.correo || "";
        clientPhone.value = cliente.telefono || "";
        clientAddress.value = cliente.direccion || "";
    } else {
        modalTitle.textContent = "Nuevo cliente";
        saveClientButton.textContent = "Guardar cliente";
    }

    clientModal.hidden = false;
    document.body.style.overflow = "hidden";

    setTimeout(() => clientName.focus(), 50);
}

function cerrarModal() {
    clientModal.hidden = true;
    document.body.style.overflow = "";
    clientForm.reset();
    clientId.value = "";
}

// ============================================
// REGISTRAR Y EDITAR CLIENTES
// ============================================

async function guardarCliente(evento) {
    evento.preventDefault();

    if (!clientForm.reportValidity()) {
        return;
    }

    const id = clientId.value.trim();

    const cliente = {
        nombre: clientName.value.trim(),
        documento: clientDocument.value.trim(),
        correo: clientEmail.value.trim(),
        telefono: clientPhone.value.trim(),
        direccion: clientAddress.value.trim()
    };

    if (!cliente.nombre) {
        mostrarMensaje("El nombre del cliente es obligatorio.", "error");
        clientName.focus();
        return;
    }

    if (cliente.correo && !clientForm.checkValidity()) {
        mostrarMensaje("Revisa el formato de los campos ingresados.", "error");
        return;
    }

    saveClientButton.disabled = true;
    saveClientButton.textContent = id ? "Guardando cambios..." : "Guardando...";

    try {
        const url = id
            ? `${API_URL}/${encodeURIComponent(id)}`
            : API_URL;

        const datos = await solicitarAPI(url, {
            method: id ? "PUT" : "POST",
            body: JSON.stringify(cliente)
        });

        cerrarModal();

        mostrarMensaje(
            datos.mensaje ||
                (id
                    ? "Cliente actualizado correctamente."
                    : "Cliente registrado correctamente."),
            "success"
        );

        await cargarClientes();
    } catch (error) {
        console.error("Error al guardar cliente:", error);
        mostrarMensaje(error.message || "No se pudo guardar el cliente.", "error");
    } finally {
        saveClientButton.disabled = false;
        saveClientButton.textContent = clientId.value
            ? "Guardar cambios"
            : "Guardar cliente";
    }
}

// ============================================
// ACTIVAR O DESACTIVAR CLIENTE
// ============================================

async function cambiarEstado(id, nuevoEstado) {
    const cliente = clientes.find(
        elemento => String(elemento.id) === String(id)
    );

    if (!cliente) {
        mostrarMensaje("No se encontró el cliente seleccionado.", "error");
        return;
    }

    const accion = nuevoEstado === "activo"
        ? "activar"
        : "desactivar";

    const confirmado = window.confirm(
        `¿Deseas ${accion} al cliente "${cliente.nombre}"?`
    );

    if (!confirmado) {
        return;
    }

    try {
        const datos = await solicitarAPI(
            `${API_URL}/${encodeURIComponent(id)}/estado`,
            {
                method: "PATCH",
                body: JSON.stringify({ estado: nuevoEstado })
            }
        );

        mostrarMensaje(
            datos.mensaje || `Cliente ${accion}do correctamente.`,
            "success"
        );

        await cargarClientes();
    } catch (error) {
        console.error("Error al cambiar el estado:", error);
        mostrarMensaje(error.message || "No se pudo cambiar el estado.", "error");
    }
}

// ============================================
// EVENTOS
// ============================================

newClientButton.addEventListener("click", () => {
    abrirModal();
});

closeModalButton.addEventListener("click", cerrarModal);
cancelModalButton.addEventListener("click", cerrarModal);

clientForm.addEventListener("submit", guardarCliente);

searchClient.addEventListener("input", renderizarClientes);
statusFilter.addEventListener("change", renderizarClientes);

refreshButton.addEventListener("click", cargarClientes);

clientsTableBody.addEventListener("click", evento => {
    const boton = evento.target.closest("button[data-action]");

    if (!boton) {
        return;
    }

    const id = boton.dataset.id;
    const accion = boton.dataset.action;

    if (accion === "editar") {
        const cliente = clientes.find(
            elemento => String(elemento.id) === String(id)
        );

        if (cliente) {
            abrirModal(cliente);
        }
    }

    if (accion === "estado") {
        cambiarEstado(id, boton.dataset.estado);
    }
});

clientModal.addEventListener("click", evento => {
    if (evento.target === clientModal) {
        cerrarModal();
    }
});

document.addEventListener("keydown", evento => {
    if (evento.key === "Escape" && !clientModal.hidden) {
        cerrarModal();
    }
});

logoutButton.addEventListener("click", () => {
    const confirmar = window.confirm("¿Deseas cerrar tu sesión?");

    if (!confirmar) {
        return;
    }

    localStorage.removeItem("token");
    localStorage.removeItem("usuarioLogueado");

    window.location.href = "login.html";
});

// ============================================
// INICIO
// ============================================

if (verificarSesion()) {
    cargarClientes();
}
