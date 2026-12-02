import { configure } from '@testing-library/dom';

// findBy*/waitFor esperam até 5 s (padrão 1 s) antes de falhar.
configure({ asyncUtilTimeout: 5_000 });
