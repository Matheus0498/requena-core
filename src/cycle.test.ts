import { describe, it, expect } from 'vitest';
import { runMonthlyCycle } from './cycle.js';

describe('runMonthlyCycle', () => {
  it('mês recorrente pago: boleto consolidado + 3-way split fecham', () => {
    const r = runMonthlyCycle({
      rent: 2000,
      adminPercent: 10,
      condominio: 800, // inclui água+luz
      tenantPaid: true,
      hasInsurance: true,
    });
    expect(r.totalDue.toString()).toBe('2800');
    expect(r.ownerReceives.toString()).toBe('1800'); // 2000 - 10%
    expect(r.split.ownerShare.toString()).toBe('1800');
    expect(r.split.agencyShare.toString()).toBe('200');
    expect(r.split.condoShare.toString()).toBe('800');
    // invariante: soma dos 3 == total
    expect(
      r.split.ownerShare.plus(r.split.condoShare).plus(r.split.agencyShare).toString(),
    ).toBe(r.totalDue.toString());
  });

  it('com encargos extras (IPTU): pass-through soma no condoShare e tudo fecha', () => {
    const r = runMonthlyCycle({
      rent: 2000,
      adminPercent: 10,
      condominio: 800,
      iptu: 150,
      tenantPaid: true,
      hasInsurance: true,
    });
    expect(r.totalDue.toString()).toBe('2950');
    expect(r.split.ownerShare.toString()).toBe('1800');
    expect(r.split.agencyShare.toString()).toBe('200');
    expect(r.split.condoShare.toString()).toBe('950'); // 800 + 150
    expect(
      r.split.ownerShare.plus(r.split.condoShare).plus(r.split.agencyShare).toString(),
    ).toBe('2950');
  });

  it('inadimplente SEM seguro: proprietário não recebe e nada é distribuído', () => {
    const r = runMonthlyCycle({
      rent: 2000,
      adminPercent: 10,
      condominio: 800,
      tenantPaid: false,
      hasInsurance: false,
    });
    expect(r.ownerReceives.toString()).toBe('0');
    expect(r.split.ownerShare.toString()).toBe('0');
    expect(r.split.condoShare.toString()).toBe('0');
    expect(r.split.agencyShare.toString()).toBe('0');
    // o boleto ainda foi emitido normalmente
    expect(r.totalDue.toString()).toBe('2800');
  });

  it('inadimplente COM seguro: repasse garantido e split distribui', () => {
    const r = runMonthlyCycle({
      rent: 2000,
      adminPercent: 10,
      condominio: 800,
      tenantPaid: false,
      hasInsurance: true,
    });
    expect(r.payout.guaranteedByInsurance).toBe(true);
    expect(r.ownerReceives.toString()).toBe('1800');
    expect(r.split.ownerShare.toString()).toBe('1800');
    expect(
      r.split.ownerShare.plus(r.split.condoShare).plus(r.split.agencyShare).toString(),
    ).toBe('2800');
  });

  it('1ª cobrança de locação nova: calcula intermediação (agente 70%)', () => {
    const r = runMonthlyCycle({
      rent: 2000,
      adminPercent: 10,
      tenantPaid: true,
      hasInsurance: true,
      intermediacao: { months: 1, agentPercent: 70 },
    });
    expect(r.intermediacao).toBeDefined();
    expect(r.intermediacao!.totalFee.toString()).toBe('2000');
    expect(r.intermediacao!.agentShare.toString()).toBe('1400');
    expect(r.intermediacao!.agencyShare.toString()).toBe('600');
  });

  it('sem intermediação por padrão', () => {
    const r = runMonthlyCycle({
      rent: 1500,
      adminPercent: 8,
      tenantPaid: true,
      hasInsurance: false,
    });
    expect(r.intermediacao).toBeUndefined();
  });

  it('invariante de conservação em vários cenários pagos', () => {
    const casos = [
      { rent: 1234.56, adminPercent: 9.3, condominio: 333.33 },
      { rent: 999.99, adminPercent: 10, condominio: 0, iptu: 50.5 },
      { rent: 5000, adminPercent: 12, condominio: 1200, agua: 80, luz: 120 },
    ];
    for (const c of casos) {
      const r = runMonthlyCycle({ ...c, tenantPaid: true, hasInsurance: true });
      const soma = r.split.ownerShare
        .plus(r.split.condoShare)
        .plus(r.split.agencyShare);
      expect(soma.toString()).toBe(r.totalDue.toString());
    }
  });
});
