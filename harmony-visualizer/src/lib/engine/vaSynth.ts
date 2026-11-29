interface SynthVoice {
	osc1: OscillatorNode;
	osc2: OscillatorNode;
	osc2Gain: GainNode;
	filter: BiquadFilterNode;
	env: GainNode;
	released: boolean;
}

function midiToFreq(midi: number): number {
	return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Zero-dependency offline polyphonic subtractive synthesizer.
 * Two lightly detuned oscillators -> velocity-scaled lowpass -> anti-click ADSR -> master bus.
 */
export class VaSynth {
	private ctx: AudioContext;
	private masterGain: GainNode;
	private compressor: DynamicsCompressorNode;
	private voices = new Map<number, SynthVoice>();

	constructor(ctx: AudioContext) {
		this.ctx = ctx;
		this.masterGain = ctx.createGain();
		this.masterGain.gain.value = 0.26;

		this.compressor = ctx.createDynamicsCompressor();
		this.compressor.threshold.value = -14;
		this.compressor.knee.value = 18;
		this.compressor.ratio.value = 6;
		this.compressor.attack.value = 0.005;
		this.compressor.release.value = 0.15;

		this.masterGain.connect(this.compressor);
		this.compressor.connect(ctx.destination);
	}

	noteOn(midi: number, velocity = 80): void {
		// Re-trigger safety: cleanly release any prior voice on the same MIDI note
		if (this.voices.has(midi)) {
			this.releaseVoice(this.voices.get(midi)!);
			this.voices.delete(midi);
		}

		const now = this.ctx.currentTime;
		const freq = midiToFreq(midi);
		const velNorm = Math.max(0.05, Math.min(1, velocity / 127));

		const osc1 = this.ctx.createOscillator();
		osc1.type = 'triangle';
		osc1.frequency.setValueAtTime(freq, now);

		const osc2 = this.ctx.createOscillator();
		osc2.type = 'sawtooth';
		osc2.frequency.setValueAtTime(freq, now);
		osc2.detune.setValueAtTime(6, now);

		const osc2Gain = this.ctx.createGain();
		osc2Gain.gain.setValueAtTime(0.32, now);

		const filter = this.ctx.createBiquadFilter();
		filter.type = 'lowpass';
		filter.Q.setValueAtTime(1.2, now);
		const cutoff = 900 + velNorm * (3200 - 900);
		filter.frequency.setValueAtTime(cutoff, now);

		const env = this.ctx.createGain();
		env.gain.setValueAtTime(0.0001, now);
		// Anti-click ADSR: Attack 15ms, Decay 180ms, Sustain 0.72 * velNorm
		env.gain.linearRampToValueAtTime(velNorm, now + 0.015);
		env.gain.linearRampToValueAtTime(velNorm * 0.72, now + 0.015 + 0.18);

		osc1.connect(filter);
		osc2.connect(osc2Gain);
		osc2Gain.connect(filter);
		filter.connect(env);
		env.connect(this.masterGain);

		osc1.start(now);
		osc2.start(now);

		this.voices.set(midi, {
			osc1,
			osc2,
			osc2Gain,
			filter,
			env,
			released: false
		});
	}

	noteOff(midi: number): void {
		const voice = this.voices.get(midi);
		if (!voice) return;
		this.voices.delete(midi);
		this.releaseVoice(voice);
	}

	stopAll(): void {
		for (const voice of this.voices.values()) {
			this.releaseVoice(voice);
		}
		this.voices.clear();
	}

	private releaseVoice(voice: SynthVoice): void {
		if (voice.released) return;
		voice.released = true;

		const now = this.ctx.currentTime;
		const releaseTime = 0.22;
		try {
			voice.env.gain.cancelScheduledValues(now);
			voice.env.gain.setValueAtTime(Math.max(0.0001, voice.env.gain.value), now);
			voice.env.gain.exponentialRampToValueAtTime(0.0001, now + releaseTime);
			const stopAt = now + releaseTime + 0.03;
			voice.osc1.stop(stopAt);
			voice.osc2.stop(stopAt);
			voice.osc1.onended = () => {
				try {
					voice.osc1.disconnect();
					voice.osc2.disconnect();
					voice.osc2Gain.disconnect();
					voice.filter.disconnect();
					voice.env.disconnect();
				} catch {
					// Ignore already-disconnected nodes
				}
			};
		} catch {
			// Ignore scheduling errors on closed AudioContext
		}
	}
}
