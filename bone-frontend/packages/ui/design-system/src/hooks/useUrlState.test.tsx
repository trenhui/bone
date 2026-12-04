import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { useUrlState } from './useUrlState';

function Probe() {
  const { values, setValues } = useUrlState(['status', 'page'] as const);
  const location = useLocation();
  return (
    <div>
      <span data-testid="status">{values.status ?? 'none'}</span>
      <span data-testid="page">{values.page ?? 'none'}</span>
      <span data-testid="search">{location.search}</span>
      <button onClick={() => setValues({ status: 'ACTIVE', page: '2' })}>set</button>
      <button onClick={() => setValues({ status: null })}>clear</button>
    </div>
  );
}

describe('useUrlState', () => {
  it('从 URL 读取指定参数，未出现的参数不出现在结果里', () => {
    render(
      <MemoryRouter initialEntries={['/policy?status=DRAFT&page=3&other=x']}>
        <Probe />
      </MemoryRouter>
    );
    expect(screen.getByTestId('status')).toHaveTextContent('DRAFT');
    expect(screen.getByTestId('page')).toHaveTextContent('3');
  });

  it('写入时保留未涉及的参数', async () => {
    render(
      <MemoryRouter initialEntries={['/policy?status=DRAFT&other=x']}>
        <Probe />
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole('button', { name: 'set' }));
    expect(screen.getByTestId('status')).toHaveTextContent('ACTIVE');
    expect(screen.getByTestId('page')).toHaveTextContent('2');
    expect(screen.getByTestId('search').textContent).toContain('other=x');
  });

  it('传 null 表示删除该参数，且不会留下空问号', async () => {
    render(
      <MemoryRouter initialEntries={['/policy?status=DRAFT']}>
        <Probe />
      </MemoryRouter>
    );
    await userEvent.click(screen.getByRole('button', { name: 'clear' }));
    expect(screen.getByTestId('status')).toHaveTextContent('none');
    expect(screen.getByTestId('search')).toHaveTextContent(/^$/);
  });
});
