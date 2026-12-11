import { describe, expect, it } from 'vitest';
import { parseCsvGrid } from '../server/csvParser.ts';

describe('server/csvParser parseCsvGrid', () => {
  it('strips UTF-8 BOM and parses standard comma-separated Zerodha Kite CSV', () => {
    const raw =
      '\uFEFFInstrument,Qty.,Avg. cost,LTP,Cur. val,P&L\n' +
      'RELIANCE,12,2450.50,2910.00,34920.00,5514.00\n' +
      'HDFCBANK,25,1540.00,1712.20,42805.00,4305.00\n';

    const grid = parseCsvGrid(raw);
    expect(grid.length).toBe(3);
    expect(grid[0][0]).toBe('Instrument');
    expect(grid[1]).toEqual(['RELIANCE', '12', '2450.50', '2910.00', '34920.00', '5514.00']);
    expect(grid[2][0]).toBe('HDFCBANK');
  });

  it('preserves commas inside double-quoted fields and escaped quotes', () => {
    const raw =
      'Scheme,Units,Avg. NAV,Value\n' +
      '"Parag Parikh Flexi Cap Fund, Direct Growth",120.5,"72.40","10,250.00"\n' +
      '"Nippon ""Small Cap"" Fund",50,140.00,7000\n';

    const grid = parseCsvGrid(raw);
    expect(grid[1][0]).toBe('Parag Parikh Flexi Cap Fund, Direct Growth');
    expect(grid[1][3]).toBe('10,250.00');
    expect(grid[2][0]).toBe('Nippon "Small Cap" Fund');
  });

  it('auto-detects tab-delimited broker exports', () => {
    const raw = 'Instrument\tQty.\tAvg. cost\nINFY\t10\t1450\nTCS\t5\t3800';
    const grid = parseCsvGrid(raw);
    expect(grid.length).toBe(3);
    expect(grid[1]).toEqual(['INFY', '10', '1450']);
    expect(grid[2]).toEqual(['TCS', '5', '3800']);
  });

  it('skips blank lines cleanly', () => {
    const raw = 'A,B\n\n1,2\n   \n3,4\n';
    const grid = parseCsvGrid(raw);
    expect(grid).toEqual([
      ['A', 'B'],
      ['1', '2'],
      ['3', '4'],
    ]);
  });
});
