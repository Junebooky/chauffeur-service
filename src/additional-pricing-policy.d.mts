export const ADDITIONAL_PRICING_VERSION: string
export type AdditionalPricingPolicy = {version:string; capturedAt:string; acknowledged:boolean; currency:'KRW'; timeZone:'Asia/Seoul'; taxIncluded:false; days:{date:string;service:string;vehicle:string;tier:'standard'|'premium'|null}[];groups:{tier:'standard'|'premium';bands:{start:string;end:string;perHour:number}[]}[];mileage:{thresholdKm:number;perKm:number}}
export function captureAdditionalPricingPolicy(journeys:readonly {date:string;service:string;vehicle:string}[],version?:unknown,capturedAt?:string): AdditionalPricingPolicy
export function isAdditionalPricingPolicy(policy:unknown): policy is AdditionalPricingPolicy
export function additionalPolicyStatus(policy:unknown,journeys:readonly {vehicle:string;service:string}[],snapshot?: ReconfirmationTermsInput): 'missing'|'invalid'|'changed'|'saved'
export function additionalPolicyRows(policy:unknown): {groups:{label:string;rows:{label:string;amount:string;unit:string}[]}[];mileage:{label:string;distance:number;amount:string;unit:string};unknown:boolean;acknowledged:boolean}|null
export type ReconfirmationTermsInput={total:number|null;taxIncluded:boolean|null;journeys:readonly {date:string;time:string;vehicle:string;service:string;pickup:string;destination:string;flight?:string|null;stops?:readonly {location:string}[];total:number|null}[]}
export function reconfirmationTerms(snapshot:ReconfirmationTermsInput): unknown
