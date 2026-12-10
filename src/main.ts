import { bootstrapApplication } from '@angular/platform-browser';
import moment from 'moment';
import 'moment/locale/bg';
import { appConfig } from './app/app.config';
import { AppComponent } from './app/app.component';

moment.locale('bg');

bootstrapApplication(AppComponent, appConfig).catch((err) => console.error(err));
