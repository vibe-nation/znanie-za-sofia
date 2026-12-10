import { BootstrapContext, bootstrapApplication } from '@angular/platform-browser';
import moment from 'moment';
import 'moment/locale/bg';

import { AppComponent } from './app/app.component';
import { config } from './app/app.config.server';

moment.locale('bg');

/* The build starts the app with this to write the event and person pages to
   HTML (`outputMode: static` in angular.json). No server runs it afterwards:
   GitHub Pages serves the files. */
const bootstrap = (context: BootstrapContext) => bootstrapApplication(AppComponent, config, context);

export default bootstrap;
