import {StoreProvider, useStore} from './store.tsx';
import {Button, Empty, Toasts} from './ui/kit.tsx';
import {Shell} from './ui/Shell.tsx';
import {ThemeProvider} from './ui/theme.tsx';
import {Building2} from 'lucide-react';
import {AccountView, ProfileView, SyncView} from './views/Account.tsx';
import {BudgetView} from './views/Budget.tsx';
import {CurveView} from './views/Curve.tsx';
import {FlowView} from './views/Flow.tsx';
import {HomeView} from './views/Home.tsx';
import {ImportView, PackageView} from './views/Import.tsx';
import {ProgramView} from './views/Program.tsx';
import {ProgressView} from './views/Progress.tsx';
import {ReportView} from './views/Report.tsx';
import {ResourcesView} from './views/Resources.tsx';
import {WorkView} from './views/Work.tsx';
import './app.css';

function View() {
  const {route, work, go} = useStore();
  switch (route.section) {
    case 'obras': return <HomeView/>;
    case 'importar': return <ImportView/>;
    case 'importar-obras': return <PackageView/>;
    case 'sincronizacion': return <SyncView/>;
    case 'cuenta': return <AccountView/>;
    case 'perfil': return <ProfileView/>;
  }
  if (!work) return <Empty icon={Building2} title="Primero crea una obra." actions={<Button tone="primary" onClick={() => go('obras')}>Ir a mis obras</Button>}>Esta sección muestra los datos de una obra.</Empty>;
  switch (route.section) {
    case 'presupuesto': return <BudgetView work={work}/>;
    case 'programa': return <ProgramView work={work}/>;
    case 'avance': return <ProgressView work={work}/>;
    case 'flujo': return <FlowView work={work}/>;
    case 'curva': return <CurveView work={work}/>;
    case 'insumos': return <ResourcesView work={work}/>;
    case 'reporte': return <ReportView work={work}/>;
    default: return <WorkView work={work}/>;
  }
}

export const App = () => <ThemeProvider><StoreProvider><Shell><View/></Shell><Toasts/></StoreProvider></ThemeProvider>;
