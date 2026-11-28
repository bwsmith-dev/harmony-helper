export namespace note {
  export enum NaiveNote {
    A,
    B,
    C,
    D,
    E,
    F,
    G
  }

  export enum Modifier {
    Neutral,
    Sharp,
    Flat
  } 
  
  export interface Note {
    inner : NaiveNote,
    modifier : Modifier,
    octave : number
  }
}
