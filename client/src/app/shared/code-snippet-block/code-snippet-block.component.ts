import { Component, input } from '@angular/core';

@Component({
  selector: 'app-code-snippet-block',
  templateUrl: './code-snippet-block.component.html',
  styleUrl: './code-snippet-block.component.scss',
})
export class CodeSnippetBlockComponent {
  readonly code = input.required<string>();
  readonly language = input<string>();
}
