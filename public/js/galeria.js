// Visor de fotos de la ficha del viaje: la principal y las de la galería en un
// <dialog> nativo, con anterior/siguiente y teclado (← → y Esc).
// Sin JavaScript, cada foto sigue siendo un enlace a la imagen.
(() => {
    const visor = document.getElementById('visor');
    if (!visor || typeof visor.showModal !== 'function') return;

    const enlaces = [...document.querySelectorAll('a[data-galeria]')];
    const imagen = visor.querySelector('.visor__imagen');
    const texto = visor.querySelector('.visor__texto');
    const contador = visor.querySelector('.visor__contador');
    let actual = 0;
    let origen = null;

    const mostrar = indice => {
        actual = (indice + enlaces.length) % enlaces.length;
        const descripcion = enlaces[actual].querySelector('img').alt;
        imagen.src = enlaces[actual].href;
        imagen.alt = descripcion;
        texto.textContent = descripcion;
        contador.textContent = `${actual + 1} de ${enlaces.length}`;
    };

    enlaces.forEach((enlace, indice) => {
        enlace.addEventListener('click', evento => {
            evento.preventDefault();
            origen = enlace;
            mostrar(indice);
            visor.showModal();
        });
    });

    visor.querySelector('.visor__anterior').addEventListener('click', () => mostrar(actual - 1));
    visor.querySelector('.visor__siguiente').addEventListener('click', () => mostrar(actual + 1));
    visor.querySelector('.visor__cerrar').addEventListener('click', () => visor.close());

    visor.addEventListener('keydown', evento => {
        if (evento.key === 'ArrowLeft') mostrar(actual - 1);
        if (evento.key === 'ArrowRight') mostrar(actual + 1);
    });
    // Un clic en el fondo (fuera de la foto y los botones) también cierra
    visor.addEventListener('click', evento => {
        if (evento.target === visor) visor.close();
    });
    // Al cerrar, el foco vuelve a la foto desde la que se abrió
    visor.addEventListener('close', () => origen?.focus());
})();
