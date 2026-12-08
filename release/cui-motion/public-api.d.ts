export interface BookControls { seek(index:number):void; go(index:number):void; next():void; prev():void; destroy():void }
export declare function mountMotionBook(host:HTMLElement, pages:HTMLElement[], onChange:(index:number)=>void):BookControls;
export declare function createMotionProgress(options:{durationMs:number;frame:(progress:number)=>void}):{seek(progress:number):void;destroy():void};
export declare function bindInputPulse(input: HTMLInputElement | HTMLTextAreaElement): () => void;
export declare function bindParticleScroll(header: HTMLElement | null): () => void;
export declare function pulse(element: HTMLElement | null, kind: 'gather'|'burst'): void;
export declare function dissolveElement(element: HTMLElement, options?: {durationMs?:number;seed?:number;onFinish?:()=>void}): {finished: Promise<'finished'|'cancelled'>;cancel():void};
export declare function createSiteMotion(): {change(region:HTMLElement,mutate:()=>void,effect:'assemble'|'scatter'):void;destroy():void};
export declare function createParticleTransfer(source:HTMLElement,target:HTMLElement,options?:{keepTrigger?:boolean;pixelLocal?:boolean;zIndex?:number;marker?:string;recipe?:unknown}):{play(open:boolean,callbacks:{frame?:(progress:number,nativePanel:number,nativeButton:number,canvasOpacity:number)=>void;finish:()=>void}):void;rest():void;moved():boolean;dispose():void};
export type StagedResult = 'finished' | 'cancelled' | 'timeout' | 'fallback';
export interface StagedTransfer {
  readonly phase: 'departing' | 'waiting' | 'arriving' | StagedResult;
  readonly finished: Promise<StagedResult>;
  attachTarget(target: HTMLElement): boolean;
  cancel(): void;
}
export declare function createStagedParticleTransfer(source: HTMLElement, options?: { departureMs?: number; arrivalMs?: number; timeoutMs?: number }): StagedTransfer;
export declare function isCuiEnabled():boolean;
export declare function setCuiEnabled(enabled:boolean):void;
export declare function subscribeCui(callback:()=>void):()=>void;
