import type { octaves } from "#lib/model/octaves-input.ts";

export namespace tokens {
  export class MarkdownBlock {
    body : string;

    constructor(_body : string) {
      this.body = _body;
    }

    render() : string {
      return "MARKDOWN BLOCKS NEED RENDERING FUNC!!\n" + this.body;
    }
  }

  export class PlayChord {
    chord : string;

    constructor(_chord : string) {
      this.chord = _chord;
    }

    getChord() : string {
      return this.chord;
    }

    intoOctaveInput() : octaves.OctaveInput {
      return {
        chord : this.getChord()
      };
    }
  }
}