/* ==========================================================================
   CATÁLOGO INTERACTIVO
   Carga los artículos, los agrupa en tarjetas, aplica filtros y búsqueda, y
   muestra el detalle del producto elegido.
   ========================================================================== */
const Catalogo = (() => {
    // `valor` debe coincidir exactamente con el campo `linea` de los datos
    const LINEAS = [
        { id: "latex", valor: "Látex" },
        { id: "aceite", valor: "Aceite" },
        { id: "anticorrosivo", valor: "Anticorrosivo" },
        { id: "madera", valor: "Madera" },
        { id: "especialidades", valor: "Especialidades" },
        { id: "brochas", valor: "Brochas" },
        { id: "felpas", valor: "Felpas" },
        { id: "accesorios", valor: "Accesorios" },
        { id: "masking", valor: "Masking Tape" }
    ];

    const estado = { linea: "todos", busqueda: "" };
    let grupos = [];
    let detalle = {};           // elementos de la ventana de detalle
    let grupoAbierto = null;
    let botonOrigen = null;

    /**
     * ÚNICO punto de acceso a los datos. Al conectar la API sobre SAE, basta
     * con reemplazar el cuerpo por un fetch que devuelva los mismos campos:
     *   const respuesta = await fetch(URL_API);
     *   if (!respuesta.ok) throw new Error(respuesta.status);
     *   return respuesta.json();
     */
    async function obtenerProductos() {
        return PRODUCTOS_SAE;
    }

    function agruparProductos(productos) {
        const mapa = new Map();

        productos.forEach(producto => {
            const linea = LINEAS.find(l => l.valor === producto.linea);
            if (!linea) return;

            const llave = `${linea.id}|${producto.marca}|${producto.descripcion}`;
            if (!mapa.has(llave)) {
                mapa.set(llave, { linea, descripcion: producto.descripcion, articulos: [] });
            }
            mapa.get(llave).articulos.push(producto);
        });

        const lista = [...mapa.values()];
        lista.forEach(grupo => grupo.articulos.sort((a, b) => a.orden - b.orden));
        // Dentro de cada línea, primero Corona (marca principal de la tienda)
        const prioridad = grupo => (grupo.articulos[0].marca === "Corona" ? 0 : 1);
        lista.sort((a, b) => LINEAS.indexOf(a.linea) - LINEAS.indexOf(b.linea) || prioridad(a) - prioridad(b));
        return lista;
    }

    /** Artículo que se muestra primero: el galón; en herramientas, la primera medida */
    function articuloInicial(grupo) {
        return grupo.articulos.find(a => a.tamano === "galon") || grupo.articulos[0];
    }

    // La tarjeta solo lleva imagen y nombre; todo lo demás va en el detalle
    function crearTarjeta(grupo, indice) {
        const articulo = articuloInicial(grupo);
        return `
            <article class="product-card" data-grupo="${indice}">
                <div class="product-card__image-box" data-tipo="${articulo.tamano ? "envase" : "herramienta"}">
                    <img ${atributosImagen(articulo)} alt="" class="product-card__image" loading="lazy">
                </div>
                <h3 class="product-card__title">
                    <button type="button" class="product-card__open" aria-haspopup="dialog">${escaparHTML(grupo.descripcion)}</button>
                </h3>
            </article>
        `;
    }

    /* -------------------------- Detalle del producto ---------------------- */

    function articuloSeleccionado() {
        const marcado = detalle.opciones.querySelector("input:checked");
        return grupoAbierto.articulos.find(a => a.cve_art === marcado.value);
    }

    /** Cambia la foto con una transición y ajusta su escala según el envase */
    function mostrarImagen(articulo) {
        prepararImagen(detalle.imagen, articulo);
        detalle.media.dataset.tamano = articulo.tamano || "";
        detalle.medida.textContent = articulo.presentacion;
        detalle.nota.hidden = !articulo.referencial;

        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        detalle.imagen.animate(
            [{ opacity: 0, translate: "28px 0" }, { opacity: 1, translate: "0 0" }],
            { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
        );
    }

    function textoDisponibilidad({ disponible, agotado }) {
        if (agotado) return { texto: "Fuera de stock", clase: "stock--pedido" };
        if (disponible === true) return { texto: "En stock", clase: "" };
        if (disponible === false) return { texto: "Sobre pedido", clase: "stock--pedido" };
        return { texto: "Consultar disponibilidad", clase: "stock--consulta" };
    }

    /** Muestra código, foto y disponibilidad de la presentación elegida */
    function actualizarDetalle() {
        const articulo = articuloSeleccionado();
        const estado = textoDisponibilidad(articulo);

        detalle.codigo.textContent = articulo.codigo;
        mostrarImagen(articulo);
        detalle.estado.textContent = estado.texto;
        detalle.estado.className = `stock ${estado.clase}`.trim();
        // Sin existencias no se puede agregar ni cotizar esa presentación
        detalle.agregar.disabled = Boolean(articulo.agotado);
        detalle.whatsapp.hidden = Boolean(articulo.agotado);
        actualizarEnlaceCotizacion()
        mostrarCaracteristicas(articulo);
    }

        /** Cuántos galones trae cada envase */
    const ENVASES = {
        cuarto: { galones: 0.25, nombre: "cuarto" },
        galon: { galones: 1, nombre: "galón" },
        cubeta: { galones: 5, nombre: "cubeta" }
    };

    /** Convierte el rendimiento por galón al del envase elegido */
    function rendimientoPorEnvase({ rendimiento, tamano }) {
        const envase = ENVASES[tamano];
        if (!rendimiento || !envase) return rendimiento;

        const metros = Math.round(parseFloat(rendimiento) * envase.galones);
        return rendimiento.replace(/^.* por galón/, `Aprox. ${metros} m² por ${envase.nombre}`);
    }

    /** Características del producto: el rendimiento cambia según el envase */
    function mostrarCaracteristicas(articulo) {
        detalle.uso.textContent = articulo.uso;
        detalle.beneficios.innerHTML = articulo.beneficios
            .map(texto => `<li>${escaparHTML(texto)}</li>`).join("");
        detalle.beneficios.hidden = !articulo.beneficios.length;

        const datos = [["Rendimiento", rendimientoPorEnvase(articulo)], ["Secado", articulo.secado]]
            .filter(([, valor]) => valor);
        detalle.datos.innerHTML = datos
            .map(([nombre, valor]) => `<div><dt>${nombre}</dt><dd>${escaparHTML(valor)}</dd></div>`).join("");
        detalle.datos.hidden = !datos.length;
    }

    /** El botón de WhatsApp siempre refleja la presentación y cantidad visibles */
    function actualizarEnlaceCotizacion() {
        detalle.whatsapp.href = Carrito.enlaceCotizacion(
            articuloSeleccionado().cve_art,
            limitarCantidad(detalle.cantidad.value)
        );
    }

    function abrirDetalle(tarjeta) {
        grupoAbierto = grupos[tarjeta.dataset.grupo];
        botonOrigen = tarjeta.querySelector(".product-card__open");

        // La búsqueda puede haber apuntado a una presentación concreta
        const inicial = grupoAbierto.articulos.find(a => a.cve_art === tarjeta.dataset.codigo)
            || articuloInicial(grupoAbierto);

        detalle.categoria.textContent = `${grupoAbierto.linea.valor} · ${inicial.marca}`;
        detalle.nombre.textContent = grupoAbierto.descripcion;
        detalle.imagen.alt = grupoAbierto.descripcion;
        detalle.etiqueta.textContent = inicial.etiqueta || "Presentación";
       
        detalle.opciones.innerHTML = grupoAbierto.articulos.map(articulo => `
            <label class="option${articulo.disponible === false || articulo.agotado ? " option--pedido" : ""}">
                <input type="radio" name="presentacion" value="${escaparHTML(articulo.cve_art)}"${articulo === inicial ? " checked" : ""}>
                <span>${escaparHTML(articulo.presentacion)}</span>
            </label>
        `).join("");
        detalle.cantidad.value = 1;
        // Se descargan antes las fotos de todos los tamaños para que el cambio sea fluido
        grupoAbierto.articulos.forEach(articulo => { new Image().src = articulo.imagen; });
        actualizarDetalle();

        detalle.ventana.querySelectorAll("details").forEach(bloque => { bloque.open = false; });
        document.body.classList.add("no-scroll");
        detalle.ventana.showModal();
        detalle.contenido.scrollTop = 0;
    }

    function configurarDetalle() {
        const porId = id => document.getElementById(id);
        detalle = {
            ventana: porId("product-detail"),
            contenido: porId("detail-content"),
            cerrar: porId("detail-close"),
            media: porId("detail-media"),
            imagen: porId("detail-image"),
            medida: porId("detail-size"),
            nota: porId("detail-image-note"),
            uso: porId("detail-use"),
            beneficios: porId("detail-benefits"),
            datos: porId("detail-specs"),
            categoria: porId("detail-category"),
            nombre: porId("detail-title"),
            codigo: porId("detail-code"),
            estado: porId("detail-stock"),
            etiqueta: porId("detail-options-label"),
            opciones: porId("detail-options"),
            formulario: porId("detail-form"),
            agregar: document.querySelector('#detail-form [type="submit"]'),
            cantidad: porId("detail-qty"),
            whatsapp: porId("detail-whatsapp")
        };

        detalle.cerrar.addEventListener("click", () => detalle.ventana.close());

        cerrarAlPulsarFondo(detalle.ventana);

        // Se dispara con cualquier forma de cierre, incluida la tecla Escape
        detalle.ventana.addEventListener("close", () => {
            document.body.classList.remove("no-scroll");
            botonOrigen.focus({ preventScroll: true });
        });

        detalle.opciones.addEventListener("change", actualizarDetalle);

        detalle.cantidad.addEventListener("input", actualizarEnlaceCotizacion);
        detalle.cantidad.addEventListener("change", () => {
            detalle.cantidad.value = limitarCantidad(detalle.cantidad.value);
            actualizarEnlaceCotizacion();
        });

        detalle.formulario.addEventListener("click", evento => {
            const boton = evento.target.closest("button[data-accion]");
            if (!boton) return;
            const paso = boton.dataset.accion === "sumar" ? 1 : -1;
            detalle.cantidad.value = limitarCantidad(limitarCantidad(detalle.cantidad.value) + paso);
            actualizarEnlaceCotizacion();
        });

        detalle.formulario.addEventListener("submit", evento => {
            evento.preventDefault();
            const codigo = articuloSeleccionado().cve_art;
            const cantidad = limitarCantidad(detalle.cantidad.value);
            detalle.ventana.close();
            Carrito.agregar(codigo, cantidad);
        });
    }

    /* --------------------------- Filtros y búsqueda ----------------------- */

    /* ----------------------------- Skeleton loader ------------------------ */

    // Filtrar es inmediato: estas pausas (ms) dejan ver las tarjetas de carga
    const ESPERA = { inicial: 300, categoria: 250, busqueda: 350 };
    let temporizadorCarga;

    /**
     * Añade tarjetas de carga a una rejilla. Reutilizan las clases de la tarjeta
     * real y el nombre va invisible, así miden lo mismo y nada salta al cambiar.
     */
    function renderizarEsqueletos(contenedor, cantidad, titulos = []) {
        const tarjetas = Array.from({ length: cantidad }, (_, i) => `
            <div class="skeleton-card" aria-hidden="true">
                <div class="product-card__image-box skeleton"></div>
                <div class="product-card__title">
                    <span class="skeleton-card__text skeleton">${escaparHTML(titulos[i] || "Producto")}</span>
                </div>
            </div>
        `);
        contenedor.insertAdjacentHTML("beforeend", tarjetas.join(""));
    }

    /** Cambia entre las tarjetas de carga y los productos ya filtrados */
    function alternarCarga(cargando) {
        const grid = document.getElementById("products-grid");
        grid.querySelectorAll(".skeleton-card").forEach(tarjeta => tarjeta.remove());
        grid.classList.toggle("is-loading", cargando);
        grid.setAttribute("aria-busy", String(cargando));
    }

    /** Muestra el total de resultados y, si no hay, el estado vacío */
    function mostrarResultado(cantidad) {
        alternarCarga(false);
        document.getElementById("catalog-count").textContent =
            cantidad === 1 ? "1 producto" : `${cantidad} productos`;
        document.getElementById("catalog-empty").hidden = cantidad > 0;
    }

    /** Filtra las tarjetas; con `espera` muestra antes las tarjetas de carga */
    function aplicarFiltros(espera = 0, mensaje = "Cargando…") {
        // Cancela la carga anterior: solo se publica el último cambio
        clearTimeout(temporizadorCarga);

        const deLaLinea = grupos.filter(g => estado.linea === "todos" || g.linea.id === estado.linea);
        const resultado = Buscador.buscar(deLaLinea, estado.busqueda);

        document.querySelectorAll("#products-grid .product-card").forEach(tarjeta => {
            const grupo = grupos[tarjeta.dataset.grupo];
            const coinciden = resultado.get(grupo);
            tarjeta.hidden = !coinciden;

            // Si la búsqueda apunta a ciertas presentaciones (un código, "cubeta",
            // una medida), el detalle se abre en una de ellas
            const preferido = coinciden && coinciden.length < grupo.articulos.length
                ? coinciden.find(a => a.tamano === "galon") || coinciden[0]
                : null;
            tarjeta.dataset.codigo = preferido ? preferido.cve_art : "";
        });

        if (!espera) {
            mostrarResultado(resultado.size);
            return;
        }

        alternarCarga(true);
        document.getElementById("catalog-count").textContent = mensaje;
        document.getElementById("catalog-empty").hidden = true;
        // Tantas tarjetas de carga como productos van a aparecer
        const titulos = grupos.filter(g => resultado.has(g)).map(g => g.descripcion);
        renderizarEsqueletos(document.getElementById("products-grid"), titulos.length || 3, titulos);
        temporizadorCarga = setTimeout(() => mostrarResultado(resultado.size), espera);
    }

    function seleccionarLinea(idLinea, espera, mensaje) {
        estado.linea = idLinea;
        document.querySelectorAll("#catalog-tabs button").forEach(boton => {
            const activo = boton.dataset.linea === idLinea;
            boton.classList.toggle("is-active", activo);
            boton.setAttribute("aria-pressed", String(activo));
        });
        aplicarFiltros(espera, mensaje);
    }

    function limpiarBusqueda() {
        estado.busqueda = "";
        document.getElementById("catalog-search").value = "";
    }

    function crearPestanas() {
        const pestanas = [{ id: "todos", valor: "Todos" }, ...LINEAS];
        document.getElementById("catalog-tabs").innerHTML = pestanas.map(linea =>
            `<button type="button" class="tab" data-linea="${linea.id}">${escaparHTML(linea.valor)}</button>`
        ).join("");
    }

    function configurarEventos() {
        const grid = document.getElementById("products-grid");

        document.getElementById("catalog-tabs").addEventListener("click", evento => {
            const boton = evento.target.closest("button[data-linea]");
            if (boton) seleccionarLinea(boton.dataset.linea, ESPERA.categoria);
        });

        document.getElementById("catalog-search").addEventListener("input", evento => {
            estado.busqueda = evento.target.value;
            // Al borrar el texto se vuelve al catálogo sin espera
            if (!estado.busqueda.trim()) {
                aplicarFiltros();
                return;
            }
            // Al escribir se busca en todo el catálogo; luego una pestaña puede acotar
            if (estado.linea !== "todos") {
                seleccionarLinea("todos", ESPERA.busqueda, "Buscando…");
            } else {
                aplicarFiltros(ESPERA.busqueda, "Buscando…");
            }
        });

        document.getElementById("catalog-reset").addEventListener("click", () => {
            limpiarBusqueda();
            seleccionarLinea("todos");
        });

        // El botón del nombre cubre toda la tarjeta
        grid.addEventListener("click", evento => {
            const boton = evento.target.closest(".product-card__open");
            if (boton) abrirDetalle(boton.closest(".product-card"));
        });
    }

    /** Dibuja el catálogo y devuelve los artículos cargados */
    async function iniciar() {
        const grid = document.getElementById("products-grid");
        let productos;

        try {
            productos = await obtenerProductos();
        } catch (error) {
            console.error("No se pudo cargar el catálogo:", error);
            grid.innerHTML = `<p class="catalog__error">No pudimos cargar el catálogo. Escríbenos por WhatsApp y te ayudamos.</p>`;
            return null;
        }

        grupos = agruparProductos(productos);
        grid.innerHTML = grupos.map(crearTarjeta).join("");

        crearPestanas();
        configurarDetalle();
        configurarEventos();
        seleccionarLinea("todos", ESPERA.inicial);

        return productos;
    }

    return { iniciar, LINEAS };
})();
