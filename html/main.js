import {
    Vga,
} from './vga.js';
import {
    BlinkenLights,
} from './blinkenlights.js';
import {
    Gigatron,
} from './gigatron.js';
import {
    Gamepad,
} from './gamepad.js';
import {
    Audio,
} from './audio.js';
import {
    Loader,
} from './loader.js';
import {
    Spi,
} from './spi.js';
import {
    Gallery,
} from './gallery.js';

const {
    finalize,
} = rxjs.operators;

const HZ = 6250000;
const romUrl = 'gigatron.rom';

$(function() {
    $('[data-toggle="tooltip"]').tooltip();

    let muteButton = $('#mute');
    let unmuteButton = $('#unmute');
    let volumeSlider = $('#volume-slider');
    let vgaCanvas = $('#vga-canvas');
    let loadFileInput = $('#load-file-input');
    let vhdLabel = $('#vhd-label');
    let mountButton = $('#mount');
    let unmountButton = $('#unmount');

    /** Trigger a keydown/keyup event in response to a mousedown/mouseup event
     * @param {JQuery} $button
     * @param {string} key
     */
    function bindKeyToButton($button, key) {
        $button
            .on('mousedown', (event) => {
                event.preventDefault();
                document.dispatchEvent(new KeyboardEvent('keydown', {
                    'key': key,
                }));
                $button.addClass('pressed');
            })
            .on('mouseenter', (event) => {
                event.preventDefault();
                if (event.originalEvent.buttons & 1) {
                    document.dispatchEvent(new KeyboardEvent('keydown', {
                        'key': key,
                    }));
                    $button.addClass('pressed');
                }
            })
            .on('mouseup mouseleave', (event) => {
                event.preventDefault();
                document.dispatchEvent(new KeyboardEvent('keyup', {
                    'key': key,
                }));
                $button.removeClass('pressed');
            });
    }

    bindKeyToButton($('.gamepad-btn-a'), 'Delete');
    bindKeyToButton($('.gamepad-btn-b'), 'Insert');
    bindKeyToButton($('.gamepad-btn-start'), 'PageUp');
    bindKeyToButton($('.gamepad-btn-select'), 'PageDown');
    bindKeyToButton($('.gamepad-btn-up'), 'ArrowUp');
    bindKeyToButton($('.gamepad-btn-down'), 'ArrowDown');
    bindKeyToButton($('.gamepad-btn-left'), 'ArrowLeft');
    bindKeyToButton($('.gamepad-btn-right'), 'ArrowRight');

    // jQuery targets of current touches indexed by touch identifier
    let $touchTargets = {};

    // Mouseup can land outside the SVG, or the window can lose focus
    // before the operating system sends a release. Clear the visual state
    // and forward releases through the same path as a normal mouseup.
    function releaseButtons() {
        $('.gamepad-btn.pressed').trigger('mouseup');
        $touchTargets = {};
    }
    window.addEventListener('blur', releaseButtons);
    window.addEventListener('pagehide', releaseButtons);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) releaseButtons();
    });
    window.addEventListener('mouseup', event => {
        if (event.button === 0 && !Object.keys($touchTargets).length) releaseButtons();
    });

    // track touches within the fc30 and map them to mouse events
    $('.gamepad')
        .on('touchstart', (event) => {
            event.preventDefault();
            for (let touch of event.changedTouches) {
                let $currTarget = $(document.elementFromPoint(
                        touch.clientX, touch.clientY))
                    .filter('.gamepad-btn');
                $touchTargets[touch.identifier] = $currTarget;
                $currTarget.trigger('mousedown');
                if ($currTarget.length > 0 && navigator.vibrate) {
                    navigator.vibrate(20);
                }
            }
        })
        .on('touchmove', (event) => {
            event.preventDefault();
            for (let touch of event.changedTouches) {
                let $prevTarget = $touchTargets[touch.identifier];
                let $currTarget = $(document.elementFromPoint(
                        touch.clientX, touch.clientY))
                    .filter('.gamepad-btn');
                if ($prevTarget && $prevTarget.get(0) != $currTarget.get(0)) {
                    $prevTarget?.trigger('mouseup');
                    $touchTargets[touch.identifier] = $currTarget;
                    $currTarget.trigger('mousedown');
                    if ($currTarget.length > 0 && navigator.vibrate) {
                        navigator.vibrate(20);
                    }
                }
            }
        })
        .on('touchend touchcancel', (event) => {
            event.preventDefault();
            for (let touch of event.changedTouches) {
                let $prevTarget = $touchTargets[touch.identifier];
                $prevTarget.trigger('mouseup');
                delete $touchTargets[touch.identifier];
            }
        });

    /** display the error modal with the given message
     * @param {JQuery} body
     */
    function showError(body) {
        $('#error-modal-body')
            .empty()
            .append(body);
        $('#error-modal').modal();
    }

    /** parameters */

    const params = new URLSearchParams(window.location.search);
    let arg_rom = params && params.get('rom');
    let audiobits = params && (params.get('audiobits')|0);
    let rambits = params && params.get('rambits');
    if (!rambits || rambits < 15 || rambits > 19) rambits = 17;

    /** construct */

    let cpu = new Gigatron({
        hz: HZ,
        romAddressWidth: 16,
        ramAddressWidth: rambits,
    });

    let vga = new Vga(vgaCanvas.get(0), cpu, {
        horizontal: {
            frontPorch: 16,
            pulse: 96,
            backPorch: 48,
            visible: 640,
        },
        vertical: {
            frontPorch: 6,
            pulse: 8,
            backPorch: 27,
            visible: 480,
        },
    });

    let blinkenLights = new BlinkenLights(cpu);

    let audio = new Audio(cpu, audiobits);

    let gamepad = new Gamepad(cpu, {
        up: ['ArrowUp'],
        down: ['ArrowDown'],
        left: ['ArrowLeft'],
        right: ['ArrowRight'],
        select: ['PageDown'],
        start: ['PageUp'],
        a: ['Delete', 'Backspace', 'End'],
        b: ['Insert', 'Home'],
    });

    let loader = new Loader(cpu);

    let spi = new Spi(cpu, 0);

    loadVhdUrl('./sd.vhd', { quiet: true });

    let gallery = new Gallery(loader, audio, gamepad, spi);

    muteButton.click(function() {
        audio.mute = true;
        $([muteButton, unmuteButton]).toggleClass('d-none');
    });

    unmuteButton.click(function() {
        audio.mute = false;
        $([muteButton, unmuteButton]).toggleClass('d-none');
    });

    mountButton.click(function() {
        spi.vhdmounted = true;
        spi.setvhdlabel();
    });

    unmountButton.click(function() {
        spi.vhdmounted = false;
        spi.setvhdlabel();
    });


    volumeSlider.val(100 * audio.volume);
    volumeSlider.on('input', function(event) {
        let target = event.target;
        target.labels[0].textContent = target.value + '%';
        audio.volume = target.value / 100;
    });
    volumeSlider.trigger('input');

    /** load a GT1 file
     * @param {File} file
     */
    function loadGt1(file) {
        gamepad.stop();
        spi.stop();
        return loader.load(file)
            .pipe(finalize(() => {
                gamepad.start();
                spi.start();
            }))
            .subscribe({
                error: (error) => showError($(`\
                <p>\
                    Could not load GT1 from <code>${file.name}</code>\
                </p>\
                <hr>\
                <p class="alert alert-danger">\
                    <span class="oi oi-warning"></span> ${error.message}\
                </p>`)),
            });
    }

    function loadRom(file) {
        gamepad.stop();
        spi.stop();
        return loader.loadRom(file)
            .pipe(finalize(() => {
                gamepad.start();
                spi.start();
            }))
            .subscribe({
                error: (error) => showError($(`\
                <p>\
                    Could not load ROM from <code>${file.name}</code>\
                </p>\
                <hr>\
                <p class="alert alert-danger">\
                    <span class="oi oi-warning"></span> ${error.message}\
                </p>`)),
            });
    }

    function loadVhd(file) {
        return spi.loadvhdfile(file)
            .subscribe({
                error: (error) => showError($(`\
                <p>\
                    Could not load VHD from <code>${file.name}</code>\
                </p>\
                <hr>\
                <p class="alert alert-danger">\
                    <span class="oi oi-warning"></span> ${error.message}\
                </p>`)),
            });
    }

    function loadVhdUrl(url, { quiet = false } = {}) {
        return spi.loadvhdurl(url)
            .subscribe({
                error: (error) => {
                    if (quiet) {
                        console.log(`Could not load VHD from ${url}`, error);
                        return;
                    }
                    showError($(`\
                    <p>\
                        Could not load VHD from <code>${url}</code>\
                    </p>\
                    <hr>\
                    <p class="alert alert-danger">\
                        <span class="oi oi-warning"></span> ${error.message}\
                    </p>`));
                },
            });
    }

    /** Show help modal */
    $('#help-button').click(function() {
        const $modalBody = $('#help-modal-body');
        $('#help-modal').modal('show');
    });

    /** Capture screenshot and download as PNG */
    $('#screenshot-button').click(function() {
        try {
            // Capture thumbnail from VGA
            const thumbCanvas = vga.captureThumbnail();
            // Convert to PNG data URL
            const pngDataUrl = thumbCanvas.toDataURL('image/png');
            // Create download link
            const downloadLink = document.createElement('a');
            downloadLink.href = pngDataUrl;
            downloadLink.download = 'screenshot.png';
            // Trigger download
            document.body.appendChild(downloadLink);
            downloadLink.click();
            document.body.removeChild(downloadLink);
        } catch (error) {
            console.error('Error capturing screenshot:', error);
            showError($(`
                <p>Could not capture screenshot</p>
                <hr>
                <p class="alert alert-danger">
                    <span class="oi oi-warning"></span> ${error.message}
                </p>`));
        }
    });

    $('#gallery-button').click(async function() {
        const $galleryContainer = $('#gallery-sections');

        try {
            // Render the gallery using the gallery object's method
            await gallery.renderGallery($galleryContainer);

            // Add click handlers for program items
            $('.program-item').on('click', function() {
                const program = $(this).data('program');
                gamepad.stop()
                spi.stop();
                $('#gallery-modal').modal('hide');
                return gallery.loadProgram(program)
                    .pipe(finalize(() => {
                        gamepad.start();
                        spi.start();
                    }))
                    .subscribe({
                        error: (error) => showError($(`\
                <p>\
                   Could not load program ${program.name}\
                </p>\
                <hr>\
                <p class="alert alert-danger">\
                    <span class="oi oi-warning"></span> ${error.message}\
                </p>`)),
                    });
            })
            $('#gallery-modal').modal('show');
        } catch (error) {
            console.error('Error rendering gallery:', error);
            $galleryContainer.append('<p>Error loading gallery.</p>');
        }
    });

    loadFileInput
        .on('click', (event) => {
            loadFileInput.closest('form').get(0).reset();
        })
        .on('change', (event) => {
            let target = event.target;
            if (target.files.length != 0) {
                let file = target.files[0];
                let name = file.name.toLowerCase()
                if (name.endsWith('.rom')) {
                    loadRom(file)
                } else if (name.endsWith('.vhd')) {
                    loadVhd(file);
                } else {
                    loadGt1(file);
                }
            }
        });

    $(document)
        .on('dragenter', (event) => {
            event.preventDefault();
            event.stopPropagation();
            let dataTransfer = event.originalEvent.dataTransfer;
            dataTransfer.dropEffect = 'link';
        })
        .on('dragover', (event) => {
            event.preventDefault();
            event.stopPropagation();
        })
        .on('drop', (event) => {
            let dataTransfer = event.originalEvent.dataTransfer;
            if (dataTransfer) {
                let files = dataTransfer.files;
                if (files.length != 0) {
                    event.preventDefault();
                    event.stopPropagation();
                    let file = files[0];
                    let name = file.name.toLowerCase()
                    if (name.endsWith('.rom')) {
                        loadRom(file);
                    } else if (name.endsWith('.vhd')) {
                        loadVhd(file);
                    } else {
                        loadGt1(file);
                    }
                }
            }
        });

    let timer = 0;
    let lastdate = 0;
    let cycles = 0.0;

    /** stop the simulation loop */
    function stopRunLoop() { // eslint-disable-line
        clearTimeout(timer);
        gamepad.stop();
    }

    /** start the simulation loop */
    function startRunLoop() {
        gamepad.start();
        lastdate = audio.drain();
        timer = setInterval(() => {
            /* Self correcting simulation speed */
            let newdate = audio.drain();
            cycles += cpu.hz * Math.min(newdate-lastdate, 0.1);
            lastdate = newdate
            while (--cycles > 0) {
                cpu.tick();
                vga.tick();
                audio.tick();
                spi.tick();
                loader.tick();
            }
            blinkenLights.tick(); // don't need realtime update
            gamepad.tick();
        }, 20);

        // Chrome suspends the AudioContext on reload
        // and doesn't allow it to be resumed unless there
        // is user interaction
        if (audio.context.state === 'suspended') {
            vga.ctx.fillStyle = 'white';
            vga.ctx.textAlign = 'center';
            vga.ctx.textBaseline = 'middle';
            vga.ctx.font = '4em sans-serif';
            vga.ctx.fillText('Click to start', 320, 240);
            $(document).on('click', (event) => {
                audio.context.resume();
                $(document).off('click');
            });
        }
    }

    /** load the ROM image from url */
    function loadRomUrl(url ) {
        gamepad.stop()
        spi.stop();
        return loader.loadRomUrl(url)
            .pipe(finalize(() => {
                gamepad.start();
                spi.start();
            }))
            .subscribe({
                error: (error) => showError($(`\
                <p>\
                   Could not load ROM from <code>${url}</code>\
                </p>\
                <hr>\
                <p class="alert alert-danger">\
                    <span class="oi oi-warning"></span> ${error.message}\
                </p>`)),
            });
    }

    // Load gallery in background
    gallery.loadGallery();

    startRunLoop(); // nothing bad happens...
    loadRomUrl(arg_rom || romUrl);
});
