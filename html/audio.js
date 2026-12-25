const SAMPLES_PER_SECOND = 44100;

var AudioContext = window.AudioContext || window.webkitAudioContext;

/** Audio output */
export class Audio {
    /**
     * Create an Audio.
     * @param {Gigatron} cpu - The CPU
     */
    constructor(cpu, audiobits) {
        this.cpu = cpu;
        let context = this.context = new AudioContext();

        this.peak = 0;
        this.mute = false;
        this.volume = 0.33;
        this.cycle = 0;
        this.bias = 0;
        this.alpha = 0.99;
        this.scheduled = 0;
        this.full = false;
        this.underruns = 0;
        this.droppedSamples = 0;
        this.maxInterval = 0;
	this.audiobits = audiobits

        // Schedule at the device rate so adjacent chunks need no independent
        // 44.1 -> 48 kHz resampling at their boundaries.
        this.rate = context.sampleRate || SAMPLES_PER_SECOND;
        this.lastTime = null;
        this.running = false;
        let numSamples = Math.round(this.rate / 50);
        this.buffers = [];
        for (let i = 0; i < 8; i++) {
            let buffer = context.createBuffer(1,
                numSamples,
                this.rate);
            this.buffers.push(buffer);
        }
	let duration = this.buffers[0].duration;
        this.headBufferIndex = 0;
        this.tailBufferIndex = 0;
        this.headTime = this.tailTime = this.context.currentTime + 4 * duration;
        this.channelData = this.buffers[0].getChannelData(0);
        this.sampleIndex = 0;
    }

    // Keep the same object for the monitor and CPU loop. A new device can
    // have a different sample rate, so recreate the entire buffer pool.
    restart() {
        const previous = this.context;
        const next = new Audio(this.cpu, this.audiobits);
        next.volume = this.volume;
        next.mute = this.mute;
        Object.assign(this, next);
        if (previous.state !== 'closed') previous.close().catch(console.warn);
        const source = this.context.createBufferSource();
        source.buffer = this.context.createBuffer(1, 1, this.rate);
        source.connect(this.context.destination);
        source.start(0);
        return this.context.resume();
    }

    /** drain completed head buffers */
    drain() {
        let currentTime = this.context.currentTime;
        let headTime = this.headTime;
        let headBufferIndex = this.headBufferIndex;
        let scheduled = this.scheduled;
        let numBuffers = this.buffers.length;
        while (scheduled > 0 && headTime < currentTime) {
            headBufferIndex = headBufferIndex + 1;
	    if (headBufferIndex >= numBuffers)
		headBufferIndex = 0;
            headTime += this.buffers[headBufferIndex].duration;
            scheduled--;
        }
        this.headTime = headTime;
	this.headBufferIndex = headBufferIndex;
        this.scheduled = scheduled;
        this.full = scheduled == numBuffers;
	return currentTime;
    }

    /** flush current tail buffer */
    _flushChannelData() {
        let currentTime = this.drain();
        let context = this.context;
        let tailBufferIndex = this.tailBufferIndex;
        let buffer = this.buffers[tailBufferIndex];
        let scheduled = this.scheduled;
        let numBuffers = this.buffers.length;

        /* if the tail can't keep ahead of realtime, jump it to now */
        if (this.tailTime < currentTime) {
            this.underruns++;
            this.headTime = this.tailTime = currentTime + 3 * buffer.duration;
            this.headBufferIndex = tailBufferIndex;
            scheduled = 0;
        }
        this.peak = 0;
        if (!this.mute) {
            for (const value of this.channelData) 
                this.peak = Math.max(this.peak, Math.abs(value));
            let source = context.createBufferSource();
            source.buffer = buffer;
            source.connect(context.destination);
            source.start(this.tailTime);
        }
        scheduled++;
        this.tailTime += buffer.duration;
        tailBufferIndex = tailBufferIndex + 1;
	if (tailBufferIndex >= numBuffers)
            tailBufferIndex = 0;
        this.channelData = this.buffers[tailBufferIndex].getChannelData(0);
        this.tailBufferIndex = tailBufferIndex;
        this.scheduled = scheduled;
        this.full = scheduled == numBuffers;
	/* if (this.full) console.log('full'); */
        this.sampleIndex = 0;
    }

    /** advance simulation by one tick */
    tick() {
        this.cycle += this.rate;
        if (this.cycle >= this.cpu.hz) {
            this.cycle -= this.cpu.hz;
            if (this.full) {
                this.droppedSamples++;
                return;
            }
            const shift = this.audiobits >= 8 ? 0 : this.audiobits >= 6 ? 2 : 4;
            const sample = (this.cpu.outx >> shift) / (128 >> shift);
            this.bias = this.alpha * this.bias + (1 - this.alpha) * sample;
            this.channelData[this.sampleIndex++] = (sample - this.bias) * this.volume;
            if (this.sampleIndex === this.channelData.length) this._flushChannelData();
        }
    }
}
