var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
import { Entity, PrimaryGeneratedColumn, Column, Index, Unique } from 'typeorm';
let PermitSigEntity = class PermitSigEntity {
};
__decorate([
    PrimaryGeneratedColumn(),
    __metadata("design:type", Number)
], PermitSigEntity.prototype, "id", void 0);
__decorate([
    Column({ type: 'text' }),
    Index(),
    __metadata("design:type", String)
], PermitSigEntity.prototype, "address", void 0);
__decorate([
    Column({ type: 'integer' }),
    __metadata("design:type", Number)
], PermitSigEntity.prototype, "chainId", void 0);
__decorate([
    Column({ type: 'text' }),
    __metadata("design:type", String)
], PermitSigEntity.prototype, "token", void 0);
__decorate([
    Column({ type: 'numeric' }),
    __metadata("design:type", BigInt)
], PermitSigEntity.prototype, "nonce", void 0);
__decorate([
    Column({ type: 'text' }),
    __metadata("design:type", String)
], PermitSigEntity.prototype, "signature", void 0);
__decorate([
    Column({ type: 'text', nullable: true }),
    __metadata("design:type", Object)
], PermitSigEntity.prototype, "txHash", void 0);
__decorate([
    Column({ type: 'enum', enum: ['evm', 'tron', 'solana', 'aptos'], default: 'evm' }),
    __metadata("design:type", String)
], PermitSigEntity.prototype, "network", void 0);
__decorate([
    Column({ type: 'enum', enum: ['pending', 'success', 'failed'], default: 'pending' }),
    __metadata("design:type", String)
], PermitSigEntity.prototype, "status", void 0);
__decorate([
    Column({ type: 'timestamptz', default: () => 'now()' }),
    __metadata("design:type", Date)
], PermitSigEntity.prototype, "createdAt", void 0);
PermitSigEntity = __decorate([
    Entity({ name: 'permit2_signatures' }),
    Unique(['address', 'chainId', 'token', 'nonce']) // 幂等键
], PermitSigEntity);
export { PermitSigEntity };
//# sourceMappingURL=PermitSig.js.map