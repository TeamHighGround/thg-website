import { Component, ChangeDetectionStrategy } from '@angular/core';
import { HomeHero } from './home-hero/home-hero';
import { HomeDiscover } from './home-discover/home-discover';
import { Timeline } from "../timeline/timeline";

@Component({
  selector: 'app-home',
  imports: [HomeHero, HomeDiscover, Timeline],
  templateUrl: './home.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './home.scss'
})
export class Home {

}
