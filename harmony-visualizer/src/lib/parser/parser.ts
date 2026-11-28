import { tokens } from "./tokens";

export namespace parser {
  export abstract class ParserToken {}

  export abstract class HarmonyParser {
    abstract parse(raw : string) : ParserToken[]
  }

  export class MockHarmonyParser extends HarmonyParser {
    parse(raw: string): ParserToken[] {
      return [
        new tokens.MarkdownBlock("There are five key chords to making it sound more like “sick”.\n- C Major\n- A Minor\n- D Major\n - G Major\n- Em (E minor)"),
        new tokens.PlayChord("C"),
        new tokens.MarkdownBlock("There you have it!")
      ]
    }
  }
}

